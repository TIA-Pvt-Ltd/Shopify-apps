import mongoose from "mongoose";
import { DEFAULT_BLOCKED_PAGE, type PlanId } from "@traffic-blocker/shared-types";
import { countriesInContinent, getCountry, type ContinentCode } from "@traffic-blocker/country-data";
import { compileRuleset } from "../engines/compile.js";
import type { CompiledCustomRule } from "../engines/rules.js";
import { enforcementAction, normalizePlanId, PLANS, takeWithinLimit, withinLimit } from "../engines/plans.js";
import { paymentRequired } from "../lib/errors.js";
import { ASNBlock, Billing, CountryBlock, CustomRule, EdgeIntegration, IPBlock, Shop, Whitelist, type ShopDoc } from "../models/index.js";
import type { RulesetCache } from "./cache.js";

/** Plan saved for the shop. Free does not block; paid plans use their published limits. */
export async function effectivePlan(shopId: string): Promise<PlanId> {
  const shop = await Shop.findById(shopId).select("plan");
  return normalizePlanId(shop?.plan);
}

export async function assertCapacity(
  shopId: string,
  kind: "countryBlocks" | "ipBlocks" | "asnBlocks" | "customRules",
  usedAfterInsert: number,
): Promise<void> {
  const plan = await effectivePlan(shopId);
  const limit = PLANS[plan].limits[kind];
  if (limit !== null && usedAfterInsert > limit) {
    throw paymentRequired(`${PLANS[plan].name} includes ${limit} ${kind}. Upgrade to add more.`);
  }
}

export { withinLimit };

export async function assertFeature(
  shopId: string,
  feature: "edge" | "scheduledRules" | "notifications" | "blocking",
): Promise<void> {
  const plan = await effectivePlan(shopId);
  if (!PLANS[plan].limits[feature]) {
    throw paymentRequired(`${PLANS[plan].name} does not include ${feature}.`);
  }
}

export async function assertRestrictionPage(shopId: string, mode: string): Promise<void> {
  const plan = await effectivePlan(shopId);
  const tier = PLANS[plan].limits.restrictionPage;
  if (tier === "none") {
    throw paymentRequired(`${PLANS[plan].name} does not include a restriction page. Upgrade to customize blocked visitors.`);
  }
  if (tier === "default" && mode !== "generated") {
    throw paymentRequired(`${PLANS[plan].name} includes the default restriction page only. Upgrade to Pro for custom HTML and redirects.`);
  }
}

export async function assertBotProtection(shopId: string, options: { customCrawlers: number; autoBlock: boolean; wantsBlock: boolean }): Promise<void> {
  const plan = await effectivePlan(shopId);
  const tier = PLANS[plan].limits.botProtection;
  if (tier === "report" && options.wantsBlock) {
    throw paymentRequired(`${PLANS[plan].name} is report-only for bots. Upgrade to block automation.`);
  }
  if (tier !== "advanced" && (options.customCrawlers > 0 || options.autoBlock)) {
    throw paymentRequired(`Custom crawlers and automatic IP blocking require the Pro plan.`);
  }
}

export async function compileShop(shopId: string): Promise<ReturnType<typeof compileRuleset>> {
  const shop = await Shop.findById(shopId);
  if (!shop?.settings) throw new Error("Shop not found");
  const settings = shop.settings;
  const [countries, ipBlocks, allows, asns, rules, edge] = await Promise.all([
    CountryBlock.find({ shopId }),
    IPBlock.find({ shopId }),
    Whitelist.find({ shopId, type: "ip" }),
    ASNBlock.find({ shopId }),
    CustomRule.find({ shopId }),
    EdgeIntegration.findOne({ shopId, protectionActive: true }),
  ]);
  const plan = await effectivePlan(String(shop._id));
  const limits = PLANS[plan].limits;
  const blocking = limits.blocking;
  const customCrawlers = Array.isArray(settings.bot?.customCrawlers) ? settings.bot.customCrawlers : [];
  const actions: Record<string, "allow" | "block" | "monitor"> = {};
  for (const crawler of customCrawlers as Array<{ name?: string; action?: "allow" | "block" | "monitor" }>) {
    if (!crawler.name || !crawler.action) continue;
    actions[crawler.name] = crawler.action === "block" && limits.botProtection !== "advanced" ? "monitor" : crawler.action;
  }
  const byAge = <T extends { createdAt?: Date }>(rules: T[]) => [...rules].sort((left, right) => (left.createdAt?.getTime() ?? 0) - (right.createdAt?.getTime() ?? 0));
  return compileRuleset({
    shopId: String(shop._id),
    version: Date.now(),
    allowlistOverride: settings.allowlistOverride !== false,
    failMode: settings.failMode === "closed" ? "closed" : "open",
    enforcementMode: settings.enforcementMode === "edge" ? "edge" : "shopify_native",
    edgeProtectionActive: Boolean(edge?.protectionActive) && limits.edge,
    countries: (blocking ? takeWithinLimit(byAge(countries), limits.countryBlocks, (rule) => rule.enabled) : []).map((rule) => ({
      id: String(rule._id),
      countryCode: rule.countryCode,
      enabled: rule.enabled,
      expiresAt: rule.expiresAt,
      schedule: rule.schedule ?? undefined,
    })),
    ipBlocks: (blocking ? takeWithinLimit(byAge(ipBlocks), limits.ipBlocks, (rule) => rule.enabled) : []).map((rule) => ({
      id: String(rule._id),
      cidr: rule.cidr,
      enabled: rule.enabled,
      expiresAt: rule.expiresAt,
    })),
    ipAllows: allows.map((rule) => ({
      id: String(rule._id),
      cidr: rule.value,
      enabled: rule.enabled,
      expiresAt: rule.expiresAt,
    })),
    asns: (blocking ? takeWithinLimit(byAge(asns), limits.asnBlocks, (rule) => rule.enabled) : []).map((rule) => ({
      id: String(rule._id),
      asn: rule.asn,
      enabled: rule.enabled,
      expiresAt: rule.expiresAt,
    })),
    customRules: (blocking ? takeWithinLimit(byAge(rules), limits.customRules, (rule) => rule.enabled) : rules).map((rule) => ({
      id: String(rule._id),
      name: rule.name,
      priority: rule.priority,
      enabled: rule.enabled,
      combinator: rule.combinator as "and" | "or",
      conditions: rule.conditions as CompiledCustomRule["conditions"],
      action: enforcementAction(plan, rule.action as CompiledCustomRule["action"]),
      expiresAt: rule.expiresAt?.toISOString(),
      schedule: rule.schedule ?? undefined,
    })),
    bot: {
      allowVerifiedSearchCrawlers: settings.bot?.allowVerifiedSearchCrawlers !== false,
      allowVerifiedAiCrawlers: settings.bot?.allowVerifiedAiCrawlers === true,
      customCrawlerActions: actions,
      unknownBotAction: enforcementAction(plan, (settings.bot?.unknownBotAction as CompiledCustomRule["action"]) ?? "monitor"),
      maliciousBotAction: enforcementAction(plan, (settings.bot?.maliciousBotAction as CompiledCustomRule["action"]) ?? "block"),
      datacenterAction: enforcementAction(plan, (settings.bot?.datacenterAction as CompiledCustomRule["action"]) ?? "monitor"),
    },
    vpn: {
      vpnAction: enforcementAction(plan, (settings.vpn?.vpnAction as CompiledCustomRule["action"]) ?? "monitor"),
      proxyAction: enforcementAction(plan, (settings.vpn?.proxyAction as CompiledCustomRule["action"]) ?? "monitor"),
      torAction: enforcementAction(plan, (settings.vpn?.torAction as CompiledCustomRule["action"]) ?? "challenge"),
    },
    rateLimit: {
      enabled: blocking && settings.rateLimit?.enabled !== false,
      requestsPerSecond: settings.rateLimit?.requestsPerSecond ?? 10,
      requestsPerMinute: settings.rateLimit?.requestsPerMinute ?? 120,
      requestsPerHour: settings.rateLimit?.requestsPerHour ?? 2000,
      blockMinutes: settings.rateLimit?.blockMinutes ?? 15,
      exemptIps: settings.rateLimit?.exemptIps ?? [],
      exemptPaths: settings.rateLimit?.exemptPaths ?? [],
    },
  });
}

export async function publishRules(shopId: string, cache: RulesetCache): Promise<ReturnType<typeof compileRuleset>> {
  const token = await cache.begin(shopId);
  const compiled = await compileShop(shopId);
  if ((await cache.current(shopId)) === token) await cache.set(shopId, compiled);
  return compiled;
}

export async function refreshRules(shopId: string, cache: RulesetCache): Promise<void> {
  await cache.invalidate(shopId);
  await publishRules(shopId, cache);
}

/** Save the Shopify plan and rebuild enforcement when it changes. */
export async function saveShopPlan(shop: ShopDoc, plan: PlanId, cache?: RulesetCache, rebuild = false): Promise<PlanId> {
  const previous = normalizePlanId(shop.plan);
  const status = plan === "FREE" ? "inactive" : "active";
  if (shop.plan !== plan) {
    shop.plan = plan;
    await shop.save();
  }
  let billing = await Billing.findOne({ shopId: shop._id });
  if (!billing) billing = new Billing({ shopId: shop._id, plan, status });
  if (billing.plan !== plan || billing.status !== status) {
    billing.plan = plan;
    billing.status = status;
    billing.shopifyPlanName = plan.toLowerCase();
    await billing.save();
  }
  if (cache && (previous !== plan || rebuild)) await refreshRules(String(shop._id), cache);
  return plan;
}

export async function enforcePlanCaps(shopId: string, plan: PlanId): Promise<void> {
  const limits = PLANS[normalizePlanId(plan)].limits;
  await disableBeyond(CountryBlock as unknown as mongoose.Model<{ enabled: boolean }>, shopId, limits.countryBlocks);
  await disableBeyond(IPBlock as unknown as mongoose.Model<{ enabled: boolean }>, shopId, limits.ipBlocks);
  await disableBeyond(ASNBlock as unknown as mongoose.Model<{ enabled: boolean }>, shopId, limits.asnBlocks);
  await disableBeyond(CustomRule as unknown as mongoose.Model<{ enabled: boolean }>, shopId, limits.customRules);
  if (!limits.edge) {
    await EdgeIntegration.updateMany(
      { shopId, protectionActive: true },
      {
        $set: {
          protectionActive: false,
          status: "failed",
          lastMessage: "Edge protection was turned off because the current plan does not include it. Remove the provider ruleset if a previous deployment is still published.",
        },
      },
    );
  }
  const shop = await Shop.findById(shopId);
  if (shop?.settings?.blockedPage) {
    const mode = String((shop.settings.blockedPage as { mode?: string }).mode ?? "generated");
    if (limits.restrictionPage === "none" || (limits.restrictionPage === "default" && mode !== "generated")) {
      shop.settings.blockedPage = { ...DEFAULT_BLOCKED_PAGE };
      shop.markModified("settings");
      await shop.save();
    }
  }
}

async function disableBeyond(model: mongoose.Model<{ enabled: boolean }>, shopId: string, limit: number | null): Promise<void> {
  if (limit === null) return;
  const rules = await model.find({ shopId, enabled: true }).sort({ createdAt: 1 });
  for (const rule of rules.slice(limit)) {
    rule.enabled = false;
    await rule.save();
  }
}

export function assertScheduleAllowed(shopPlan: PlanId, mode?: string): void {
  if ((mode === "temporary" || mode === "scheduled") && !PLANS[shopPlan].limits.scheduledRules) {
    throw paymentRequired("Temporary and scheduled rules require the Starter plan or higher.");
  }
}

export function countryLabel(code: string): string {
  return getCountry(code)?.name ?? code;
}

export function continentCountries(continent: ContinentCode): string[] {
  return countriesInContinent(continent).map((country) => country.code);
}

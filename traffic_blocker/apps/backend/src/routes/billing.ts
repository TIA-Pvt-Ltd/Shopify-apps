import type { Router } from "express";
import { z } from "zod";
import { shopSettingsSchema } from "@traffic-blocker/rule-schemas";
import { planFromActiveSubscriptions, planFromPartnerName, PLANS } from "../engines/plans.js";
import { sendData } from "../lib/http.js";
import { logger } from "../logger.js";
import { effectivePlan, saveShopPlan } from "../services/plans.js";
import { loadBillingPage } from "../services/shopify-billing.js";
import { ensureOfflineAccessToken } from "../shopify/tokens.js";
import { asyncRoute, publicSettings, protectionStatus, refresh, shopOf, syncInstalledShopMetafields, type AppRuntime } from "../http/shared.js";

export function mountShopRoutes(router: Router, runtime: AppRuntime): void {
  router.get("/billing", asyncRoute(async (req, res) => {
    const header = req.header("authorization") ?? "";
    const sessionToken = header.startsWith("Bearer ") ? header.slice(7).trim() : undefined;
    sendData(res, await loadBillingPage(shopOf(req), runtime.config, sessionToken));
  }));

  router.put("/shops/plan", asyncRoute(async (req, res) => {
    const shop = shopOf(req);
    const body = z.object({
      planHandle: z.string().max(80).optional(),
      subscriptions: z.array(z.object({
        name: z.string().max(80),
        status: z.string().max(40),
      })).max(20).optional(),
    }).parse(req.body);
    const fromHandle = planFromPartnerName(body.planHandle);
    const fromSubscriptions = body.subscriptions ? planFromActiveSubscriptions(body.subscriptions) : null;
    const reported = fromHandle ?? fromSubscriptions;
    const plan = reported ?? await effectivePlan(String(shop._id));
    if (reported) await saveShopPlan(shop, reported, runtime.cache, Boolean(body.planHandle));
    logger.info({ shop: shop.shopDomain, plan, planHandle: body.planHandle ?? null }, "shop plan synced");
    sendData(res, { plan, limits: PLANS[plan].limits });
  }));

  router.get("/shops/me", asyncRoute(async (req, res) => {
    const shop = shopOf(req);
    const plan = await effectivePlan(String(shop._id));
    sendData(res, {
      shopDomain: shop.shopDomain,
      demo: shop.demo === true,
      plan,
      limits: PLANS[plan].limits,
      billingStatus: "inactive",
      trialEndsAt: null,
      settings: publicSettings(shop),
      protection: await protectionStatus(shop, runtime.geoip.configured),
    });
  }));

  router.put("/shops/settings", asyncRoute(async (req, res) => {
    const shop = shopOf(req);
    const body = shopSettingsSchema.parse(req.body);
    shop.settings.enforcementMode = body.enforcementMode;
    shop.settings.failMode = body.failMode;
    shop.settings.allowlistOverride = body.allowlistOverride;
    shop.settings.timezone = body.timezone;
    shop.settings.notifications = {
      countryBlock: body.notifyOnCountryBlock,
      attack: body.notifyOnAttack,
      bot: body.notifyOnBot,
      edgeFailure: body.notifyOnEdgeFailure,
      email: body.emailNotifications,
      dailyReport: body.dailyReport,
      weeklyReport: body.weeklyReport,
      emailAddress: body.notificationEmail ?? "",
    };
    if (body.bot) shop.settings.bot = { ...shop.settings.bot, ...body.bot };
    if (body.vpn) shop.settings.vpn = body.vpn;
    if (body.rateLimit) shop.settings.rateLimit = body.rateLimit;
    shop.markModified("settings");
    await shop.save();
    await refresh(runtime, String(shop._id));
    try {
      const accessToken = await ensureOfflineAccessToken(shop, runtime.config);
      await syncInstalledShopMetafields(shop, accessToken, runtime.config, true);
    } catch (error) {
      logger.warn({ err: error, shop: shop.shopDomain }, "shop metafield sync failed");
    }
    sendData(res, publicSettings(shop));
  }));
}

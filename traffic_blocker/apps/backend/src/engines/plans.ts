import type { BillingInterval, PlanId, PlanLimits } from "@traffic-blocker/shared-types";

export interface PlanDefinition {
  id: PlanId;
  name: string;
  description: string;
  monthlyPrice: number;
  annualPrice: number;
  trialDays: number;
  limits: PlanLimits;
}

/**
 * Entitlements for the plans published in Shopify Partners → Pricing.
 * Shopify charges the published price. This catalog only decides what each plan unlocks.
 * Public plans: starter $29/month (7-day trial), pro $79/month (7-day trial).
 */
export const PLANS: Record<PlanId, PlanDefinition> = {
  FREE: {
    id: "FREE",
    name: "Free",
    description: "Monitor-only protection with short history. Upgrade to block traffic.",
    monthlyPrice: 0,
    annualPrice: 0,
    trialDays: 0,
    limits: {
      countryBlocks: 0,
      ipBlocks: 0,
      asnBlocks: 0,
      customRules: 0,
      analyticsRetentionDays: 7,
      blocking: false,
      botProtection: "report",
      restrictionPage: "none",
      edge: false,
      notifications: false,
      scheduledRules: false,
    },
  },
  STARTER: {
    id: "STARTER",
    name: "Starter",
    description: "Blocking with country, IP, ASN, and custom rule quotas plus basic bot protection.",
    monthlyPrice: 29,
    annualPrice: 0,
    trialDays: 7,
    limits: {
      countryBlocks: 20,
      ipBlocks: 30,
      asnBlocks: 50,
      customRules: 25,
      analyticsRetentionDays: 30,
      blocking: true,
      botProtection: "basic",
      restrictionPage: "default",
      edge: false,
      notifications: true,
      scheduledRules: true,
    },
  },
  PRO: {
    id: "PRO",
    name: "Pro",
    description: "Unlimited rules, advanced bots, full restriction page builder, and longer history.",
    monthlyPrice: 79,
    annualPrice: 0,
    trialDays: 7,
    limits: {
      countryBlocks: null,
      ipBlocks: null,
      asnBlocks: null,
      customRules: null,
      analyticsRetentionDays: 365,
      blocking: true,
      botProtection: "advanced",
      restrictionPage: "full",
      edge: true,
      notifications: true,
      scheduledRules: true,
    },
  },
};

export interface PublishedPlanCard {
  id: PlanId;
  name: string;
  priceLabel: string;
  trialLabel: string | null;
  features: string[];
}

/** Plan cards for the admin. Prices match the public plans in Shopify app distribution. */
export function publishedPlanCards(): PublishedPlanCard[] {
  return (["FREE", "STARTER", "PRO"] as const).map((id) => {
    const plan = PLANS[id];
    return {
      id,
      name: plan.name,
      priceLabel: plan.monthlyPrice === 0 ? "Free" : `$${plan.monthlyPrice}/month`,
      trialLabel: plan.trialDays > 0 ? `${plan.trialDays}-day trial` : null,
      features: featuresFor(plan),
    };
  });
}

function featuresFor(plan: PlanDefinition): string[] {
  const limits = plan.limits;
  const lines: string[] = [];
  if (!limits.blocking) {
    lines.push("Monitor storefront traffic");
  } else {
    lines.push(limits.countryBlocks === null ? "Block traffic from any country" : `Block traffic from ${limits.countryBlocks} countries`);
    lines.push(limits.ipBlocks === null ? "Block any number of IP addresses" : `Block up to ${limits.ipBlocks} IP addresses`);
    lines.push(limits.asnBlocks === null ? "Block any number of networks" : `Block up to ${limits.asnBlocks} networks`);
    lines.push(limits.customRules === null ? "Unlimited custom rules" : `Create up to ${limits.customRules} custom rules`);
    lines.push(limits.botProtection === "advanced" ? "Advanced bot controls" : "Basic bot blocking");
    lines.push(limits.restrictionPage === "full" ? "Full restriction page" : "Default restriction page");
    if (limits.edge) lines.push("Edge protection");
  }
  lines.push(`${limits.analyticsRetentionDays} days of history`);
  return lines;
}

/** Map legacy plan ids from older installs onto the current Free / Starter / Pro catalog. */
export function normalizePlanId(value: string | null | undefined): PlanId {
  if (value === "PRO" || value === "ADVANCED") return "PRO";
  if (value === "STARTER" || value === "GROWTH") return "STARTER";
  if (value === "FREE") return "FREE";
  return "FREE";
}

export function intervalFromBillingPeriod(value: string | null | undefined): BillingInterval {
  const key = (value ?? "").toUpperCase();
  if (key.includes("ANNUAL") || key.includes("YEAR")) return "ANNUAL";
  return "EVERY_30_DAYS";
}

/** Pick the highest published plan among Shopify App Pricing item handles. */
export function planFromSubscriptionHandles(handles: Array<string | null | undefined>): PlanId | null {
  const plans = handles.map((handle) => planFromPartnerName(handle)).filter((plan): plan is PlanId => plan !== null);
  if (plans.includes("PRO")) return "PRO";
  if (plans.includes("STARTER")) return "STARTER";
  return null;
}

export function planPrice(plan: PlanId, interval: BillingInterval): number {
  return interval === "ANNUAL" ? PLANS[plan].annualPrice : PLANS[plan].monthlyPrice;
}

/** Partner Dashboard plan names → app entitlements. Matching is case-insensitive. */
const PARTNER_PLAN_NAMES: Record<string, PlanId> = {
  starter: "STARTER",
  pro: "PRO",
  // Private $0 plan from the Partner Dashboard, used to exercise paid features.
  "shopify test": "PRO",
  "shopify-test": "PRO",
  shopify_test: "PRO",
};

export function planFromPartnerName(name: string | null | undefined): PlanId | null {
  if (!name) return null;
  return PARTNER_PLAN_NAMES[name.trim().toLowerCase()] ?? null;
}

/** Shopify-hosted plan picker for apps using managed App Pricing. */
export function managedPricingUrl(shopDomain: string, appHandle: string): string {
  const store = shopDomain.replace(/\.myshopify\.com$/i, "");
  return `https://admin.shopify.com/store/${encodeURIComponent(store)}/charges/${encodeURIComponent(appHandle)}/pricing_plans`;
}

export interface PartnerPlanSubscription {
  id: string;
  name: string;
  status: string;
  test: boolean;
  trialDays: number;
  createdAt: string | null;
  currentPeriodEnd: string | null;
  interval: BillingInterval | null;
}

export function trialEndFrom(createdAt: string | null, trialDays: number): Date | null {
  if (!createdAt || trialDays <= 0) return null;
  const start = new Date(createdAt);
  if (Number.isNaN(start.getTime())) return null;
  return new Date(start.getTime() + trialDays * 24 * 60 * 60 * 1000);
}

/** Prefer a recognized active subscription. Pro wins when more than one is active. */
export function pickPartnerSubscription(subscriptions: PartnerPlanSubscription[]): PartnerPlanSubscription | null {
  const active = subscriptions.filter((subscription) => subscription.status.toUpperCase() === "ACTIVE" && planFromPartnerName(subscription.name));
  active.sort((left, right) => (planFromPartnerName(left.name) === "PRO" ? -1 : 1) - (planFromPartnerName(right.name) === "PRO" ? -1 : 1));
  return active[0] ?? null;
}

export function entitledPlan(
  billing: { status?: string | null; plan?: string | null; trialEndsAt?: Date | string | null } | null | undefined,
): PlanId {
  if (!billing) return "FREE";
  if (billing.status === "active") return normalizePlanId(billing.plan);
  if (billing.status === "trial" && billing.trialEndsAt && new Date(billing.trialEndsAt).getTime() > Date.now()) {
    return normalizePlanId(billing.plan);
  }
  return "FREE";
}

export function withinLimit(limit: number | null, used: number): boolean {
  return limit === null || used < limit;
}

export interface UsageCounts {
  countryBlocks: number;
  ipBlocks: number;
  asnBlocks: number;
  customRules: number;
}

export function usageViolations(plan: PlanId, usage: UsageCounts): string[] {
  const limits = PLANS[plan].limits;
  const violations: string[] = [];
  if (limits.countryBlocks !== null && usage.countryBlocks > limits.countryBlocks) violations.push("countryBlocks");
  if (limits.ipBlocks !== null && usage.ipBlocks > limits.ipBlocks) violations.push("ipBlocks");
  if (limits.asnBlocks !== null && usage.asnBlocks > limits.asnBlocks) violations.push("asnBlocks");
  if (limits.customRules !== null && usage.customRules > limits.customRules) violations.push("customRules");
  return violations;
}

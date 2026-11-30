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
    annualPrice: 290,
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
    annualPrice: 790,
    trialDays: 14,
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

/** Map legacy plan ids from older installs onto the current Free / Starter / Pro catalog. */
export function normalizePlanId(value: string | null | undefined): PlanId {
  if (value === "PRO" || value === "ADVANCED") return "PRO";
  if (value === "STARTER" || value === "GROWTH") return "STARTER";
  if (value === "FREE") return "FREE";
  return "FREE";
}

export function planPrice(plan: PlanId, interval: BillingInterval): number {
  return interval === "ANNUAL" ? PLANS[plan].annualPrice : PLANS[plan].monthlyPrice;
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

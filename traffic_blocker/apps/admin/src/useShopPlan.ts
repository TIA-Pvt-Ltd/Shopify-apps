import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import type { PlanId, PlanLimits } from "@traffic-blocker/shared-types";

export interface ShopPlanState {
  plan: PlanId;
  limits: PlanLimits;
  billingStatus: string;
  trialEndsAt: string | null;
}

const FREE_LIMITS: PlanLimits = {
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
};

export function useShopPlan() {
  return useQuery({
    queryKey: ["shop"],
    queryFn: () => api<ShopPlanState>("/api/v1/shops/me"),
    select: (data) => ({
      plan: data.plan ?? "FREE",
      limits: data.limits ?? FREE_LIMITS,
      billingStatus: data.billingStatus ?? "trial",
      trialEndsAt: data.trialEndsAt ?? null,
    }),
  });
}

export function upgradeMessage(feature: string): string {
  return `${feature} requires a paid plan. Open Billing to upgrade to Starter or Pro.`;
}

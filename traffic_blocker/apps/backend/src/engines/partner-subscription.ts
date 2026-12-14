import { intervalFromBillingPeriod, planFromPartnerName, planFromSubscriptionHandles } from "./plans.js";
import type { BillingInterval, PlanId } from "@traffic-blocker/shared-types";

export interface BillingSubscription {
  handle: string;
  name: string;
  amount: string | null;
  currency: string | null;
  interval: BillingInterval;
  priceLabel: string;
  trialEndsAt: string | null;
  cancelAtEndOfCycle: boolean;
  periodEndsAt: string | null;
  pendingHandle: string | null;
  plan: PlanId | null;
}

interface PriceNode {
  __typename?: string;
  currency?: string | null;
  currencyCode?: string | null;
  amount?: unknown;
}

interface ItemNode {
  handle?: string | null;
  description?: string | null;
  price?: PriceNode | null;
}

/** Partner API `activeSubscription` payload. Display copy lives on Shopify's plan page, not in this response. */
export interface ActiveSubscriptionNode {
  billingPeriod?: string | null;
  cancelAtEndOfCycle?: boolean | null;
  trialEndsAt?: string | null;
  currentBillingCycle?: { endTime?: string | null } | null;
  items?: ItemNode[] | null;
  pendingUpdate?: { items?: Array<{ handle?: string | null }> | null } | null;
}

export function readActiveSubscription(node: ActiveSubscriptionNode | null | undefined): BillingSubscription | null {
  if (!node) return null;
  const items = node.items ?? [];
  const handles = items.map((item) => item.handle);
  const plan = planFromSubscriptionHandles(handles);
  const chosen = items.find((item) => planFromPartnerName(item.handle)) ?? items.find((item) => item.handle) ?? null;
  const handle = chosen?.handle?.trim() || "";
  if (!handle && !chosen) return null;
  const price = readPrice(chosen?.price);
  const interval = intervalFromBillingPeriod(node.billingPeriod);
  const pendingHandle = node.pendingUpdate?.items?.map((item) => item.handle?.trim()).find((item): item is string => Boolean(item)) ?? null;
  return {
    handle,
    name: chosen?.description?.trim() || handle,
    amount: price.amount,
    currency: price.currency,
    interval,
    priceLabel: formatPlanPrice(price.amount, price.currency, interval),
    trialEndsAt: node.trialEndsAt ?? null,
    cancelAtEndOfCycle: node.cancelAtEndOfCycle === true,
    periodEndsAt: node.currentBillingCycle?.endTime ?? null,
    pendingHandle,
    plan,
  };
}

export function formatPlanPrice(amount: string | null, currency: string | null, interval: BillingInterval): string {
  if (!amount) return "Usage-based";
  const value = Number(amount);
  if (!Number.isFinite(value)) return amount;
  const formatted = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency || "USD",
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value);
  return interval === "ANNUAL" ? `${formatted}/year` : `${formatted}/month`;
}

function readPrice(price: PriceNode | null | undefined): { amount: string | null; currency: string | null } {
  if (!price) return { amount: null, currency: null };
  const currency = price.currency || price.currencyCode || null;
  if (typeof price.amount === "string" || typeof price.amount === "number") {
    return { amount: String(price.amount), currency };
  }
  if (price.amount && typeof price.amount === "object" && "amount" in price.amount) {
    const money = price.amount as { amount?: unknown; currencyCode?: unknown };
    return {
      amount: money.amount == null ? null : String(money.amount),
      currency: typeof money.currencyCode === "string" ? money.currencyCode : currency,
    };
  }
  return { amount: null, currency };
}

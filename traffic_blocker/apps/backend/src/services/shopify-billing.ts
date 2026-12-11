import type { PlanId } from "@traffic-blocker/shared-types";
import {
  entitledPlan,
  intervalFromBillingPeriod,
  planFromSubscriptionHandles,
} from "../engines/plans.js";
import type { AppConfig } from "../config.js";
import { SHOP_ID_QUERY, shopifyGraphql } from "../shopify/admin.js";
import { Billing, type ShopDoc } from "../models/index.js";

const ACTIVE_SUBSCRIPTION_QUERY = `
  query ActiveSubscription($appId: ID!, $shopId: ID!) {
    activeSubscription(appId: $appId, shopId: $shopId) {
      billingPeriod
      cancelAtEndOfCycle
      trialEndsAt
      items { handle }
    }
  }
`;

export interface PartnerActiveSubscription {
  handle: string;
  billingPeriod: string | null;
  trialEndsAt: string | null;
  cancelAtEndOfCycle: boolean;
}

interface PartnerSubscriptionData {
  activeSubscription: {
    billingPeriod: string | null;
    cancelAtEndOfCycle: boolean;
    trialEndsAt: string | null;
    items: Array<{ handle: string | null }>;
  } | null;
}

const confirmedSubscriptions = new Map<string, { at: number; subscription: PartnerActiveSubscription }>();
const CONFIRMED_TTL_MS = 2 * 60 * 1000;

export function partnerBillingConfigured(config: AppConfig): boolean {
  return Boolean(config.shopifyPartnerOrgId && config.shopifyPartnerAccessToken && config.shopifyAppGid);
}

export async function ensureShopGid(shop: ShopDoc, accessToken: string, config: AppConfig): Promise<string> {
  if (shop.shopifyShopId?.startsWith("gid://")) return shop.shopifyShopId;
  const data = await shopifyGraphql<{ shop: { id: string } }>(shop.shopDomain, accessToken, SHOP_ID_QUERY, {}, config);
  if (!data.shop?.id) throw new Error("Shopify did not return a shop id");
  shop.shopifyShopId = data.shop.id;
  await shop.save();
  return data.shop.id;
}

export async function fetchPartnerActiveSubscription(
  shopId: string,
  config: AppConfig,
  fresh = false,
): Promise<PartnerActiveSubscription | null> {
  if (!partnerBillingConfigured(config)) {
    throw new Error("Shopify App Pricing needs SHOPIFY_PARTNER_ORG_ID, SHOPIFY_PARTNER_API_ACCESS_TOKEN, and SHOPIFY_APP_GID");
  }
  if (!fresh) {
    const cached = confirmedSubscriptions.get(shopId);
    if (cached && Date.now() - cached.at < CONFIRMED_TTL_MS) return cached.subscription;
  }

  const response = await fetch(
    `https://partners.shopify.com/${config.shopifyPartnerOrgId}/api/${config.shopifyApiVersion}/graphql.json`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-shopify-access-token": config.shopifyPartnerAccessToken,
      },
      body: JSON.stringify({
        query: ACTIVE_SUBSCRIPTION_QUERY,
        variables: { appId: config.shopifyAppGid, shopId },
      }),
    },
  );
  const body = (await response.json()) as { data?: PartnerSubscriptionData; errors?: Array<{ message: string }> };
  if (!response.ok || body.errors?.length) {
    throw new Error(body.errors?.map((error) => error.message).join("; ") || `Partner API returned ${response.status}`);
  }

  const subscription = body.data?.activeSubscription ?? null;
  if (!subscription) {
    confirmedSubscriptions.delete(shopId);
    return null;
  }
  const plan = planFromSubscriptionHandles(subscription.items.map((item) => item.handle));
  const handle = subscription.items.find((item) => item.handle)?.handle ?? "";
  if (!plan) {
    confirmedSubscriptions.delete(shopId);
    return { handle, billingPeriod: subscription.billingPeriod, trialEndsAt: subscription.trialEndsAt, cancelAtEndOfCycle: subscription.cancelAtEndOfCycle };
  }
  const normalized: PartnerActiveSubscription = {
    handle: subscription.items.map((item) => item.handle).find((item) => planFromSubscriptionHandles([item])) ?? handle,
    billingPeriod: subscription.billingPeriod,
    trialEndsAt: subscription.trialEndsAt,
    cancelAtEndOfCycle: subscription.cancelAtEndOfCycle,
  };
  confirmedSubscriptions.set(shopId, { at: Date.now(), subscription: normalized });
  return normalized;
}

export async function persistPartnerPlan(
  shop: ShopDoc,
  subscription: PartnerActiveSubscription | null,
  options: { keepLocalTest?: boolean } = {},
): Promise<{ plan: PlanId; changed: boolean; shopifyPlanName: string }> {
  if (shop.demo) {
    const billing = await Billing.findOne({ shopId: shop._id });
    return { plan: entitledPlan(billing), changed: false, shopifyPlanName: billing?.shopifyPlanName ?? "" };
  }

  let billing = await Billing.findOne({ shopId: shop._id });
  if (!billing) billing = new Billing({ shopId: shop._id, plan: "FREE", status: "inactive" });
  const previous = entitledPlan(billing);
  const plan = subscription ? planFromSubscriptionHandles([subscription.handle]) : null;

  if (subscription && !plan) {
    return { plan: previous, changed: false, shopifyPlanName: subscription.handle };
  }

  if (!subscription || !plan) {
    if (options.keepLocalTest && billing.subscriptionId?.startsWith("local-test-")) {
      return { plan: previous, changed: false, shopifyPlanName: billing.shopifyPlanName ?? "" };
    }
    if (billing.plan === "FREE" && billing.status === "inactive" && !billing.subscriptionId && shop.plan === "FREE" && !billing.cancelAtPeriodEnd) {
      return { plan: "FREE", changed: false, shopifyPlanName: "" };
    }
    const priorStatus = billing.status;
    billing.plan = "FREE";
    billing.status = "inactive";
    billing.subscriptionId = "";
    billing.shopifyPlanName = "";
    billing.confirmationUrl = "";
    billing.cancelAtPeriodEnd = false;
    billing.set("trialEndsAt", undefined);
    await billing.save();
    const leavingPaid = previous !== "FREE" || shop.plan !== "FREE" || priorStatus === "active" || priorStatus === "trial" || priorStatus === "pending";
    if (shop.plan !== "FREE") {
      shop.plan = "FREE";
      await shop.save();
    }
    return { plan: "FREE", changed: leavingPaid, shopifyPlanName: "" };
  }

  const trialEndsAt = subscription.trialEndsAt ? new Date(subscription.trialEndsAt) : null;
  const inTrial = trialEndsAt !== null && !Number.isNaN(trialEndsAt.getTime()) && trialEndsAt.getTime() > Date.now();
  const nextStatus = inTrial ? "trial" : "active";
  if (
    billing.plan === plan &&
    billing.status === nextStatus &&
    billing.shopifyPlanName === subscription.handle &&
    billing.cancelAtPeriodEnd === subscription.cancelAtEndOfCycle &&
    shop.plan === plan
  ) {
    return { plan, changed: false, shopifyPlanName: subscription.handle };
  }

  billing.plan = plan;
  billing.status = nextStatus;
  billing.interval = intervalFromBillingPeriod(subscription.billingPeriod);
  billing.subscriptionId = "";
  billing.shopifyPlanName = subscription.handle;
  billing.cancelAtPeriodEnd = subscription.cancelAtEndOfCycle;
  billing.test = false;
  billing.confirmationUrl = "";
  if (inTrial && trialEndsAt) billing.trialEndsAt = trialEndsAt;
  else billing.set("trialEndsAt", undefined);
  await billing.save();
  if (shop.plan !== plan) {
    shop.plan = plan;
    await shop.save();
  }
  return { plan, changed: previous !== plan, shopifyPlanName: subscription.handle };
}

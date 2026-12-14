import type { PlanId } from "@traffic-blocker/shared-types";
import {
  entitledPlan,
  intervalFromBillingPeriod,
  managedPricingUrl,
  planFromSubscriptionHandles,
  publishedPlanCards,
  type PublishedPlanCard,
} from "../engines/plans.js";
import { readActiveSubscription, type ActiveSubscriptionNode, type BillingSubscription } from "../engines/partner-subscription.js";
import type { AppConfig } from "../config.js";
import { decryptSecret, encryptSecret } from "../lib/crypto.js";
import { SHOP_ID_QUERY, exchangeSessionToken, requestClientCredentials, shopifyGraphql } from "../shopify/admin.js";
import { Billing, type ShopDoc } from "../models/index.js";

const ACTIVE_SUBSCRIPTION_QUERY = `
  query ActiveSubscription($appId: ID!, $shopId: ID!) {
    activeSubscription(appId: $appId, shopId: $shopId) {
      billingPeriod
      cancelAtEndOfCycle
      trialEndsAt
      currentBillingCycle { endTime }
      items {
        handle
        description
        price {
          __typename
          currency
          ... on FlatRatePrice { amount }
        }
      }
      pendingUpdate {
        items { handle }
      }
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
  activeSubscription: ActiveSubscriptionNode | null;
}

export interface BillingPageData {
  configured: boolean;
  appHandle: string;
  planSelectionPath: string;
  pricingUrl: string;
  message: string | null;
  subscription: BillingSubscription | null;
  plans: PublishedPlanCard[];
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

function adminTokenRejected(error: unknown): boolean {
  const message = error instanceof Error ? error.message : "";
  return /403|401|non-expiring access token/i.test(message);
}

/**
 * The token saved at install is often non-expiring, and the Admin API rejects those with 403.
 * A client-credentials token works for this app's dev store. The session exchange is the merchant path.
 */
async function shopIdForBilling(shop: ShopDoc, config: AppConfig, sessionToken?: string): Promise<string> {
  if (shop.shopifyShopId?.startsWith("gid://")) return shop.shopifyShopId;
  const failures: string[] = [];
  try {
    const client = await requestClientCredentials(shop.shopDomain, config);
    return await ensureShopGid(shop, client.access_token, config);
  } catch (error) {
    failures.push(error instanceof Error ? error.message : "Client credentials were rejected");
  }
  if (sessionToken) {
    try {
      const exchanged = await exchangeSessionToken(shop.shopDomain, sessionToken, config);
      const shopId = await ensureShopGid(shop, exchanged.access_token, config);
      shop.accessTokenEncrypted = encryptSecret(exchanged.access_token, config.encryptionKey);
      if (exchanged.scope) shop.scopes = exchanged.scope;
      await shop.save();
      return shopId;
    } catch (error) {
      failures.push(error instanceof Error ? error.message : "Session token exchange was rejected");
    }
  }
  if (shop.accessTokenEncrypted) {
    try {
      return await ensureShopGid(shop, decryptSecret(shop.accessTokenEncrypted, config.encryptionKey), config);
    } catch (error) {
      if (!adminTokenRejected(error)) throw error;
      failures.push(error instanceof Error ? error.message : "Stored access token was rejected");
    }
  }
  throw new Error(failures[0] ?? "Shopify did not return a shop id");
}

function partnerErrorMessage(body: unknown, status: number): string {
  if (!body || typeof body !== "object") return `Partner API returned ${status}`;
  const errors = (body as { errors?: unknown }).errors;
  if (typeof errors === "string") return errors;
  if (Array.isArray(errors)) {
    const text = errors
      .map((error) => (error && typeof error === "object" && "message" in error && typeof error.message === "string" ? error.message : ""))
      .filter(Boolean)
      .join("; ");
    if (text) return text;
  }
  return `Partner API returned ${status}`;
}

const PARTNER_TOKEN_REJECTED = "Shopify rejected the Partner API token. In the Dev Dashboard, open Organization settings → Users → Security, create a Partner API client with Manage apps, and paste that token into SHOPIFY_PARTNER_API_ACCESS_TOKEN. SHOPIFY_PARTNER_ORG_ID must be the organization number from the Shopify CLI, not the app client id.";
const PARTNER_TOKEN_IS_STORE = "SHOPIFY_PARTNER_API_ACCESS_TOKEN is a store access token. Replace it with a Partner API client token from Dev Dashboard → Organization settings → Users → Security. The client needs the Manage apps permission.";

/** Store tokens (shpat_, shpua_) are not Partner API client tokens. Shopify answers those with 401. */
export function partnerCredentialMessage(token: string, failure?: string): string | null {
  if (/^shp(at|ua|ca|ss)_/i.test(token)) return PARTNER_TOKEN_IS_STORE;
  if (failure && /invalid access token/i.test(failure)) return PARTNER_TOKEN_REJECTED;
  return null;
}

/** True when the failure is a bad Partner API token, including after it has been rewritten into the merchant message. */
export function isPartnerCredentialError(token: string, failure: string): boolean {
  return Boolean(partnerCredentialMessage(token, failure)) || failure === PARTNER_TOKEN_REJECTED || failure === PARTNER_TOKEN_IS_STORE;
}

async function queryActiveSubscription(shopId: string, config: AppConfig): Promise<BillingSubscription | null> {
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
  const body = (await response.json().catch(() => null)) as { data?: PartnerSubscriptionData; errors?: unknown } | null;
  const failure = partnerErrorMessage(body, response.status);
  if (!response.ok || (body && "errors" in body && body.errors)) {
    throw new Error(partnerCredentialMessage(config.shopifyPartnerAccessToken, failure) ?? failure);
  }
  return readActiveSubscription(body?.data?.activeSubscription);
}

function rememberSubscription(shopId: string, view: BillingSubscription | null): PartnerActiveSubscription | null {
  if (!view) {
    confirmedSubscriptions.delete(shopId);
    return null;
  }
  const normalized: PartnerActiveSubscription = {
    handle: view.handle,
    billingPeriod: view.interval,
    trialEndsAt: view.trialEndsAt,
    cancelAtEndOfCycle: view.cancelAtEndOfCycle,
  };
  confirmedSubscriptions.set(shopId, { at: Date.now(), subscription: normalized });
  return normalized;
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
  return rememberSubscription(shopId, await queryActiveSubscription(shopId, config));
}

/** Live Shopify App Pricing contract for this store, plus the hosted plan-selection path. */
export async function loadBillingPage(shop: ShopDoc, config: AppConfig, sessionToken?: string): Promise<BillingPageData> {
  const planSelectionPath = `/charges/${encodeURIComponent(config.shopifyAppHandle)}/pricing_plans`;
  const page: BillingPageData = {
    configured: partnerBillingConfigured(config),
    appHandle: config.shopifyAppHandle,
    planSelectionPath,
    pricingUrl: managedPricingUrl(shop.shopDomain, config.shopifyAppHandle),
    message: null,
    subscription: null,
    plans: publishedPlanCards(),
  };
  if (shop.demo) {
    page.configured = true;
    page.message = "Demo stores keep the saved plan and are not billed by Shopify.";
    return page;
  }
  if (!page.configured || partnerCredentialMessage(config.shopifyPartnerAccessToken)) return page;
  try {
    const shopId = await shopIdForBilling(shop, config, sessionToken);
    const view = await queryActiveSubscription(shopId, config);
    const saved = rememberSubscription(shopId, view);
    await persistPartnerPlan(shop, saved);
    page.subscription = view;
    return page;
  } catch (error) {
    const text = error instanceof Error ? error.message : "Shopify billing could not be loaded.";
    if (!isPartnerCredentialError(config.shopifyPartnerAccessToken, text)) page.message = text;
    return page;
  }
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

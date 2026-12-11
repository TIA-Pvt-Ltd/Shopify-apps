import type { Request, Router } from "express";
import { billingSubscribeSchema, shopSettingsSchema } from "@traffic-blocker/rule-schemas";
import { managedPricingUrl, PLANS } from "../engines/plans.js";
import { HttpError } from "../lib/errors.js";
import { sendData } from "../lib/http.js";
import { decryptSecret, encryptSecret } from "../lib/crypto.js";
import { logger } from "../logger.js";
import { sanitizeShopDomain } from "../shopify/auth.js";
import { exchangeSessionToken } from "../shopify/admin.js";
import { effectivePlan, enforcePlanCaps } from "../services/plans.js";
import {
  ensureShopGid,
  fetchPartnerActiveSubscription,
  partnerBillingConfigured,
  persistPartnerPlan,
} from "../services/shopify-billing.js";
import { Billing, Shop, type ShopDoc } from "../models/index.js";
import { asyncRoute, publicSettings, protectionStatus, refresh, shopOf, type AppRuntime } from "../http/shared.js";

/** Decrypt the offline token, or refresh it from the embedded session when the encryption key rotated. */
async function resolveShopAccessToken(req: Request, shop: ShopDoc, runtime: AppRuntime): Promise<string> {
  if (shop.accessTokenEncrypted) {
    try {
      return decryptSecret(shop.accessTokenEncrypted, runtime.config.encryptionKey);
    } catch {
      // Fall through and re-exchange from the current session token.
    }
  }

  const header = req.header("authorization") ?? "";
  if (!header.startsWith("Bearer ")) {
    throw new HttpError(
      400,
      "BAD_REQUEST",
      "Shopify credentials are unavailable. Reopen the app from Shopify admin, then try upgrading again.",
    );
  }

  try {
    const exchanged = await exchangeSessionToken(shop.shopDomain, header.slice(7).trim(), runtime.config);
    shop.accessTokenEncrypted = encryptSecret(exchanged.access_token, runtime.config.encryptionKey);
    shop.scopes = exchanged.scope;
    shop.installed = true;
    await shop.save();
    return exchanged.access_token;
  } catch {
    throw new HttpError(
      400,
      "BAD_REQUEST",
      "Could not refresh the Shopify access token. Reinstall the app, then try upgrading again.",
    );
  }
}

let partnerConfigWarned = false;

async function syncPartnerPlan(req: Request, shop: ShopDoc, runtime: AppRuntime, fresh = false): Promise<void> {
  if (shop.demo) return;
  if (!partnerBillingConfigured(runtime.config)) {
    if (!partnerConfigWarned) {
      partnerConfigWarned = true;
      logger.warn("Shopify App Pricing sync needs SHOPIFY_PARTNER_ORG_ID, SHOPIFY_PARTNER_API_ACCESS_TOKEN, and SHOPIFY_APP_GID");
    }
    return;
  }
  const header = req.header("authorization") ?? "";
  if (!shop.shopifyShopId && !shop.accessTokenEncrypted && !header.startsWith("Bearer ")) return;
  try {
    const shopId = shop.shopifyShopId?.startsWith("gid://")
      ? shop.shopifyShopId
      : await ensureShopGid(shop, await resolveShopAccessToken(req, shop, runtime), runtime.config);
    const subscription = await fetchPartnerActiveSubscription(shopId, runtime.config, fresh);
    const result = await persistPartnerPlan(shop, subscription, { keepLocalTest: runtime.config.shopifyBillingTest });
    if (!result.changed) return;
    await enforcePlanCaps(String(shop._id), result.plan);
    await refresh(runtime, String(shop._id));
  } catch (error) {
    logger.warn({ err: error, shop: shop.shopDomain }, "Shopify App Pricing sync skipped");
  }
}

export function mountShopRoutes(router: Router, runtime: AppRuntime): void {
  router.get("/shops/me", asyncRoute(async (req, res) => {
    const shop = shopOf(req);
    await syncPartnerPlan(req, shop, runtime);
    const billing = await Billing.findOne({ shopId: shop._id });
    const plan = await effectivePlan(String(shop._id));
    sendData(res, {
      shopDomain: shop.shopDomain,
      demo: shop.demo === true,
      plan,
      limits: PLANS[plan].limits,
      billingStatus: billing?.status ?? "inactive",
      trialEndsAt: billing?.trialEndsAt ?? null,
      settings: publicSettings(shop),
      protection: await protectionStatus(shop, runtime.geoip.configured),
    });
  }));

  router.put("/shops/settings", asyncRoute(async (req, res) => {
    const shop = shopOf(req);
    const body = shopSettingsSchema.parse(req.body);
    if (body.enforcementMode === "edge") {
      const { assertFeature } = await import("../services/plans.js");
      await assertFeature(String(shop._id), "edge");
    }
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
    sendData(res, publicSettings(shop));
  }));

  router.get("/billing", asyncRoute(async (req, res) => {
    const shop = shopOf(req);
    await syncPartnerPlan(req, shop, runtime, true);
    const billing = await Billing.findOne({ shopId: shop._id });
    sendData(res, {
      currentPlan: await effectivePlan(String(shop._id)),
      status: billing?.status ?? "inactive",
      interval: billing?.interval ?? null,
      trialEndsAt: billing?.trialEndsAt ?? null,
      shopifyPlanName: billing?.shopifyPlanName ?? "",
      cancelAtPeriodEnd: billing?.cancelAtPeriodEnd === true,
      partnerBillingConfigured: partnerBillingConfigured(runtime.config),
      pricingUrl: managedPricingUrl(shop.shopDomain, runtime.config.shopifyAppHandle),
      plans: Object.values(PLANS),
    });
  }));

  router.post("/billing/subscribe", asyncRoute(async (req, res) => {
    const shop = shopOf(req);
    billingSubscribeSchema.parse(req.body ?? {});
    const pricingUrl = managedPricingUrl(shop.shopDomain, runtime.config.shopifyAppHandle);
    sendData(res, { confirmationUrl: pricingUrl, activated: false, mode: "shopify_app_pricing" });
  }));

  router.post("/billing/cancel", asyncRoute(async (req, res) => {
    const shop = shopOf(req);
    sendData(res, {
      confirmationUrl: managedPricingUrl(shop.shopDomain, runtime.config.shopifyAppHandle),
      status: "redirect",
    });
  }));
}

export function mountBillingCallback(runtime: AppRuntime) {
  return asyncRoute(async (req, res) => {
    const shopDomain = sanitizeShopDomain(String(req.query.shop ?? ""));
    if (!shopDomain) throw new HttpError(400, "BAD_REQUEST", "Billing return is invalid");
    const shop = await Shop.findOne({ shopDomain });
    if (!shop) throw new HttpError(404, "NOT_FOUND", "Shop not found");
    if (partnerBillingConfigured(runtime.config) && (shop.shopifyShopId || shop.accessTokenEncrypted)) {
      try {
        const shopId = shop.shopifyShopId?.startsWith("gid://")
          ? shop.shopifyShopId
          : await ensureShopGid(shop as ShopDoc, decryptSecret(shop.accessTokenEncrypted, runtime.config.encryptionKey), runtime.config);
        const subscription = await fetchPartnerActiveSubscription(shopId, runtime.config, true);
        const result = await persistPartnerPlan(shop as ShopDoc, subscription, { keepLocalTest: runtime.config.shopifyBillingTest });
        if (result.changed) {
          await enforcePlanCaps(String(shop._id), result.plan);
          await refresh(runtime, String(shop._id));
        }
      } catch (error) {
        logger.warn({ err: error, shop: shopDomain }, "billing return sync failed");
      }
    }
    res.redirect(`${runtime.config.appUrl}/billing?shop=${encodeURIComponent(shopDomain)}&billing=updated`);
  });
}

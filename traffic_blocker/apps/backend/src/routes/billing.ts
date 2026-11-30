import type { Request, Router } from "express";
import { billingSubscribeSchema, shopSettingsSchema } from "@traffic-blocker/rule-schemas";
import { PLANS, planPrice } from "../engines/plans.js";
import type { PlanId } from "@traffic-blocker/shared-types";
import { HttpError } from "../lib/errors.js";
import { sendData } from "../lib/http.js";
import { decryptSecret, encryptSecret } from "../lib/crypto.js";
import { sanitizeShopDomain } from "../shopify/auth.js";
import { CANCEL_MUTATION, exchangeSessionToken, shopifyGraphql, SUBSCRIPTION_MUTATION } from "../shopify/admin.js";
import { effectivePlan, enforcePlanCaps } from "../services/plans.js";
import { Billing, Shop, type ShopDoc } from "../models/index.js";
import { asyncRoute, publicSettings, protectionStatus, refresh, shopOf, type AppRuntime } from "../http/shared.js";

function publicAppUrl(req: Request, runtime: AppRuntime): string {
  const configured = runtime.config.appUrl.replace(/\/$/, "");
  if (!/localhost|127\.0\.0\.1/i.test(configured)) return configured;
  const host = req.header("x-forwarded-host") || req.header("host") || "";
  const proto = req.header("x-forwarded-proto") || (host.includes("trycloudflare.com") ? "https" : "http");
  if (host && !/localhost|127\.0\.0\.1/i.test(host)) return `${proto}://${host}`.replace(/\/$/, "");
  return configured;
}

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

export function mountShopRoutes(router: Router, runtime: AppRuntime): void {
  router.get("/shops/me", asyncRoute(async (req, res) => {
    const shop = shopOf(req);
    const billing = await Billing.findOne({ shopId: shop._id });
    const plan = await effectivePlan(String(shop._id));
    sendData(res, {
      shopDomain: shop.shopDomain,
      demo: shop.demo === true,
      plan,
      limits: PLANS[plan].limits,
      billingStatus: billing?.status ?? "trial",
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
    const billing = await Billing.findOne({ shopId: shop._id });
    sendData(res, {
      currentPlan: await effectivePlan(String(shop._id)),
      status: billing?.status ?? "trial",
      interval: billing?.interval ?? null,
      trialEndsAt: billing?.trialEndsAt ?? null,
      plans: Object.values(PLANS),
      localBillingFallback: runtime.config.shopifyBillingTest,
    });
  }));

  router.post("/billing/subscribe", asyncRoute(async (req, res) => {
    const shop = shopOf(req);
    const body = billingSubscribeSchema.parse(req.body);
    if (PLANS[body.plan].monthlyPrice <= 0) {
      throw new HttpError(400, "BAD_REQUEST", "Choose Starter or Pro to start a paid subscription");
    }

    const activateLocally = async (reason: string) => {
      await Billing.findOneAndUpdate(
        { shopId: shop._id },
        {
          $set: {
            plan: body.plan,
            interval: body.interval,
            status: "active",
            subscriptionId: `local-test-${body.plan.toLowerCase()}`,
            confirmationUrl: "",
            test: true,
          },
        },
        { upsert: true },
      );
      shop.plan = body.plan;
      await shop.save();
      await enforcePlanCaps(String(shop._id), body.plan);
      await refresh(runtime, String(shop._id));
      sendData(res, {
        confirmationUrl: null,
        activated: true,
        mode: "local_test",
        reason,
        plan: body.plan,
      });
    };

    let token: string;
    try {
      token = await resolveShopAccessToken(req, shop, runtime);
    } catch (error) {
      if (runtime.config.shopifyBillingTest) {
        await activateLocally(error instanceof Error ? error.message : "Shopify token unavailable");
        return;
      }
      throw error;
    }

    const price = planPrice(body.plan, body.interval);
    let data: {
      appSubscriptionCreate: {
        confirmationUrl: string | null;
        userErrors: Array<{ message: string }>;
        appSubscription: { id: string; status: string } | null;
      };
    };
    try {
      data = await shopifyGraphql(shop.shopDomain, token, SUBSCRIPTION_MUTATION, {
        name: `Traffic Blocker ${PLANS[body.plan].name}`,
        returnUrl: `${publicAppUrl(req, runtime)}/api/v1/billing/callback?shop=${encodeURIComponent(shop.shopDomain)}&plan=${body.plan}&interval=${body.interval}`,
        trialDays: PLANS[body.plan].trialDays,
        test: runtime.config.shopifyBillingTest,
        lineItems: [{ plan: { appRecurringPricingDetails: { price: { amount: price, currencyCode: "USD" }, interval: body.interval } } }],
      }, runtime.config);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Shopify billing request failed";
      if (runtime.config.shopifyBillingTest && /public distribution|Billing API/i.test(message)) {
        await activateLocally(message);
        return;
      }
      throw new HttpError(502, "BILLING_ERROR", message);
    }
    const errors = data.appSubscriptionCreate.userErrors;
    if (errors.length) {
      const message = errors.map((error) => error.message).join("; ");
      if (runtime.config.shopifyBillingTest && /public distribution|Billing API/i.test(message)) {
        await activateLocally(message);
        return;
      }
      throw new HttpError(400, "BILLING_ERROR", message);
    }
    await Billing.findOneAndUpdate(
      { shopId: shop._id },
      {
        $set: {
          plan: body.plan,
          interval: body.interval,
          status: "pending",
          subscriptionId: data.appSubscriptionCreate.appSubscription?.id ?? "",
          confirmationUrl: data.appSubscriptionCreate.confirmationUrl ?? "",
          test: runtime.config.shopifyBillingTest,
        },
      },
      { upsert: true },
    );
    sendData(res, { confirmationUrl: data.appSubscriptionCreate.confirmationUrl, activated: false, mode: "shopify" });
  }));

  router.post("/billing/cancel", asyncRoute(async (req, res) => {
    const shop = shopOf(req);
    const billing = await Billing.findOne({ shopId: shop._id });
    if (billing?.subscriptionId) {
      try {
        const token = await resolveShopAccessToken(req, shop, runtime);
        await shopifyGraphql(shop.shopDomain, token, CANCEL_MUTATION, { id: billing.subscriptionId }, runtime.config);
      } catch {
        // Still cancel locally if Shopify revoke fails.
      }
    }
    if (billing) {
      billing.status = "cancelled";
      billing.plan = "FREE";
      await billing.save();
    }
    shop.plan = "FREE";
    await shop.save();
    await enforcePlanCaps(String(shop._id), "FREE");
    await refresh(runtime, String(shop._id));
    sendData(res, { status: "cancelled", plan: "FREE" });
  }));
}

export function mountBillingCallback(runtime: AppRuntime) {
  return asyncRoute(async (req, res) => {
    const shopDomain = sanitizeShopDomain(String(req.query.shop ?? ""));
    const requested = String(req.query.plan ?? "");
    const plan = requested === "STARTER" || requested === "PRO" ? (requested as PlanId) : null;
    if (!shopDomain || !plan) throw new HttpError(400, "BAD_REQUEST", "Billing return is invalid");
    const shop = await Shop.findOne({ shopDomain });
    if (!shop) throw new HttpError(404, "NOT_FOUND", "Shop not found");
    const billing = await Billing.findOne({ shopId: shop._id });
    if (billing) {
      billing.status = "active";
      billing.plan = plan;
      await billing.save();
    }
    shop.plan = plan;
    await shop.save();
    await enforcePlanCaps(String(shop._id), plan);
    await refresh(runtime, String(shop._id));
    res.redirect(`${runtime.config.appUrl}/billing?shop=${shopDomain}&billing=updated`);
  });
}

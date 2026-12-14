import type { Router } from "express";
import { shopSettingsSchema } from "@traffic-blocker/rule-schemas";
import { PLANS } from "../engines/plans.js";
import { sendData } from "../lib/http.js";
import { effectivePlan } from "../services/plans.js";
import { loadBillingPage } from "../services/shopify-billing.js";
import { asyncRoute, publicSettings, protectionStatus, refresh, shopOf, type AppRuntime } from "../http/shared.js";

export function mountShopRoutes(router: Router, runtime: AppRuntime): void {
  router.get("/billing", asyncRoute(async (req, res) => {
    const header = req.header("authorization") ?? "";
    const sessionToken = header.startsWith("Bearer ") ? header.slice(7).trim() : undefined;
    sendData(res, await loadBillingPage(shopOf(req), runtime.config, sessionToken));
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
    sendData(res, publicSettings(shop));
  }));
}

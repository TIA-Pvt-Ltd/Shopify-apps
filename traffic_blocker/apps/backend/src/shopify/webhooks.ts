import { planFromSubscriptionWebhook } from "../engines/plans.js";
import { logger } from "../logger.js";
import {
  AnalyticsDaily,
  ASNBlock,
  AuditLog,
  Billing,
  BlockEvent,
  BotDetection,
  ConfigVersion,
  CountryBlock,
  CustomRule,
  EdgeIntegration,
  IPBlock,
  Notification,
  Shop,
  TrafficSession,
  Whitelist,
  type ShopDoc,
} from "../models/index.js";
import type { RulesetCache } from "../services/cache.js";
import { saveShopPlan } from "../services/plans.js";
import { clearOfflineTokens } from "./tokens.js";

export async function handleWebhook(
  shopDomain: string,
  topic: string,
  payload: Record<string, unknown>,
  cache: RulesetCache,
): Promise<void> {
  const shop = await Shop.findOne({ shopDomain });
  if (topic === "app/uninstalled" && shop) {
    shop.installed = false;
    shop.uninstalledAt = new Date();
    clearOfflineTokens(shop as ShopDoc);
    await shop.save();
    await AuditLog.create({ shopId: shop._id, action: "uninstalled", resource: "shop" });
  }
  if (topic === "customers/data_request" && shop) {
    await AuditLog.create({
      shopId: shop._id,
      action: "data_request",
      resource: "privacy",
      metadata: { note: "Traffic Blocker stores IP hashes and shop configuration, not Shopify customer profiles." },
    });
  }
  if (topic === "customers/redact" && shop) {
    await AuditLog.create({
      shopId: shop._id,
      action: "customers_redact",
      resource: "privacy",
      metadata: { deletedCustomerRecords: 0 },
    });
  }
  if (topic === "shop/redact") await deleteShopData(shopDomain);
  if (topic === "app_subscriptions/update" && shop) await applySubscriptionUpdate(shop as ShopDoc, payload, cache);
  if (topic === "app/scopes_update" && shop) await applyScopesUpdate(shop as ShopDoc, payload);
}

async function applyScopesUpdate(shop: ShopDoc, payload: Record<string, unknown>): Promise<void> {
  const current = Array.isArray(payload.current) ? payload.current.filter((scope) => typeof scope === "string") : [];
  if (current.length === 0) return;
  shop.scopes = current.join(",");
  await shop.save();
  logger.info({ shop: shop.shopDomain, scopes: shop.scopes }, "app scopes updated");
}

async function applySubscriptionUpdate(
  shop: ShopDoc,
  payload: Record<string, unknown>,
  cache: RulesetCache,
): Promise<void> {
  const subscription = (payload.app_subscription ?? payload) as { name?: unknown; status?: unknown; plan_handle?: unknown };
  const status = typeof subscription.status === "string" ? subscription.status : "";
  const name = typeof subscription.name === "string" ? subscription.name : "";
  const handle = typeof subscription.plan_handle === "string" ? subscription.plan_handle : "";
  const plan = planFromSubscriptionWebhook(status, name || handle);
  if (!plan) return;
  const saved = await saveShopPlan(shop, plan, cache);
  if (saved !== plan) return;
  logger.info({ shop: shop.shopDomain, plan, status }, "subscription plan updated");
}

export async function deleteShopData(shopDomain: string): Promise<void> {
  const shop = await Shop.findOne({ shopDomain });
  if (!shop) return;
  const shopId = shop._id;
  await Promise.all([
    CountryBlock.deleteMany({ shopId }),
    IPBlock.deleteMany({ shopId }),
    ASNBlock.deleteMany({ shopId }),
    CustomRule.deleteMany({ shopId }),
    BlockEvent.deleteMany({ shopId }),
    TrafficSession.deleteMany({ shopId }),
    AnalyticsDaily.deleteMany({ shopId }),
    BotDetection.deleteMany({ shopId }),
    Whitelist.deleteMany({ shopId }),
    Notification.deleteMany({ shopId }),
    Billing.deleteMany({ shopId }),
    EdgeIntegration.deleteMany({ shopId }),
    ConfigVersion.deleteMany({ shopId }),
    AuditLog.deleteMany({ shopId }),
  ]);
  await shop.deleteOne();
}

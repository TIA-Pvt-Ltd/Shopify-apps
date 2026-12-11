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
import { getConfig } from "../config.js";
import { logger } from "../logger.js";
import { enforcePlanCaps, refreshRules } from "../services/plans.js";
import { fetchPartnerActiveSubscription, partnerBillingConfigured, persistPartnerPlan } from "../services/shopify-billing.js";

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
    shop.accessTokenEncrypted = "";
    await shop.save();
    await AuditLog.create({ shopId: shop._id, action: "uninstalled", resource: "shop" });
  }
  if (topic === "app_subscriptions/update" && shop) {
    await applySubscriptionWebhook(shop as ShopDoc, payload, cache);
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
}

async function applySubscriptionWebhook(shop: ShopDoc, _payload: Record<string, unknown>, cache: RulesetCache): Promise<void> {
  const config = getConfig();
  if (!partnerBillingConfigured(config) || !shop.shopifyShopId?.startsWith("gid://")) return;
  try {
    const subscription = await fetchPartnerActiveSubscription(shop.shopifyShopId, config, true);
    const result = await persistPartnerPlan(shop, subscription);
    if (!result.changed) return;
    await enforcePlanCaps(String(shop._id), result.plan);
    await refreshRules(String(shop._id), cache);
  } catch (error) {
    logger.warn({ err: error, shop: shop.shopDomain }, "Shopify App Pricing webhook sync skipped");
  }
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

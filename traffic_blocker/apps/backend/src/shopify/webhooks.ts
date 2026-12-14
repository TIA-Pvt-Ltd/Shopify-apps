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
} from "../models/index.js";
import type { RulesetCache } from "../services/cache.js";

export async function handleWebhook(
  shopDomain: string,
  topic: string,
  _payload: Record<string, unknown>,
  _cache: RulesetCache,
): Promise<void> {
  const shop = await Shop.findOne({ shopDomain });
  if (topic === "app/uninstalled" && shop) {
    shop.installed = false;
    shop.uninstalledAt = new Date();
    shop.accessTokenEncrypted = "";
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

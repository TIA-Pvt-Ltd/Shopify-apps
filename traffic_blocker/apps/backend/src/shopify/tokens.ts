import type { AppConfig } from "../config.js";
import { decryptSecret, encryptSecret } from "../lib/crypto.js";
import { logger } from "../logger.js";
import { Shop, type ShopDoc } from "../models/index.js";
import {
  exchangeSessionToken,
  migrateOfflineToken,
  refreshOfflineToken,
  type OfflineAccessToken,
} from "./admin.js";

const REFRESH_SKEW_MS = 5 * 60 * 1000;
const inflight = new Map<string, Promise<string>>();

export function expiresAtFrom(expiresIn: number | undefined, now = Date.now()): Date | undefined {
  return expiresIn && expiresIn > 0 ? new Date(now + expiresIn * 1000) : undefined;
}

export function shopHasExpiringToken(shop: Pick<ShopDoc, "refreshTokenEncrypted">): boolean {
  return Boolean(shop.refreshTokenEncrypted);
}

export function accessTokenNeedsRefresh(
  shop: Pick<ShopDoc, "accessTokenExpiresAt" | "refreshTokenEncrypted">,
  now = Date.now(),
): boolean {
  if (!shop.refreshTokenEncrypted) return true;
  if (!shop.accessTokenExpiresAt) return true;
  return shop.accessTokenExpiresAt.getTime() - now <= REFRESH_SKEW_MS;
}

export async function persistOfflineToken(shop: ShopDoc, token: OfflineAccessToken, config: AppConfig): Promise<void> {
  shop.accessTokenEncrypted = encryptSecret(token.access_token, config.encryptionKey);
  shop.refreshTokenEncrypted = token.refresh_token ? encryptSecret(token.refresh_token, config.encryptionKey) : "";
  const accessExpires = expiresAtFrom(token.expires_in);
  const refreshExpires = expiresAtFrom(token.refresh_token_expires_in);
  if (accessExpires) shop.accessTokenExpiresAt = accessExpires;
  else shop.set("accessTokenExpiresAt", undefined);
  if (refreshExpires) shop.refreshTokenExpiresAt = refreshExpires;
  else shop.set("refreshTokenExpiresAt", undefined);
  if (token.scope) shop.scopes = token.scope;
  await shop.save();
}

export function clearOfflineTokens(shop: ShopDoc): void {
  shop.accessTokenEncrypted = "";
  shop.refreshTokenEncrypted = "";
  shop.set("accessTokenExpiresAt", undefined);
  shop.set("refreshTokenExpiresAt", undefined);
}

/**
 * Return a usable Admin API token. Legacy non-expiring tokens are migrated,
 * and expiring tokens are refreshed or reissued before Shopify rejects them.
 */
export async function ensureOfflineAccessToken(
  shop: ShopDoc,
  config: AppConfig,
  sessionToken?: string,
): Promise<string> {
  const pending = inflight.get(shop.shopDomain);
  if (pending) return pending;
  const work = resolveOfflineAccessToken(shop, config, sessionToken).finally(() => {
    inflight.delete(shop.shopDomain);
  });
  inflight.set(shop.shopDomain, work);
  return work;
}

async function resolveOfflineAccessToken(shop: ShopDoc, config: AppConfig, sessionToken?: string): Promise<string> {
  if (!shop.accessTokenEncrypted && !sessionToken) {
    throw new Error("Shop has no Shopify access token");
  }

  if (shop.accessTokenEncrypted && !shopHasExpiringToken(shop)) {
    try {
      const migrated = await migrateOfflineToken(
        shop.shopDomain,
        decryptSecret(shop.accessTokenEncrypted, config.encryptionKey),
        config,
      );
      await persistOfflineToken(shop, migrated, config);
      return migrated.access_token;
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (/invalid subject token/i.test(message)) {
        clearOfflineTokens(shop);
        await shop.save();
        logger.warn({ shop: shop.shopDomain }, "stored offline token is no longer valid; waiting for the merchant to reopen the app");
      }
      if (!sessionToken) throw error;
      logger.warn({ err: error, shop: shop.shopDomain }, "legacy offline token migration failed; exchanging the merchant session");
    }
  }

  if (shop.accessTokenEncrypted && shopHasExpiringToken(shop) && !accessTokenNeedsRefresh(shop)) {
    return decryptSecret(shop.accessTokenEncrypted, config.encryptionKey);
  }

  if (sessionToken) {
    const exchanged = await exchangeSessionToken(shop.shopDomain, sessionToken, config);
    await persistOfflineToken(shop, exchanged, config);
    return exchanged.access_token;
  }

  if (!shop.refreshTokenEncrypted) throw new Error("Shop has no Shopify refresh token");
  const refreshed = await refreshOfflineToken(
    shop.shopDomain,
    decryptSecret(shop.refreshTokenEncrypted, config.encryptionKey),
    config,
  );
  await persistOfflineToken(shop, refreshed, config);
  return refreshed.access_token;
}

export async function migrateLegacyOfflineTokens(config: AppConfig): Promise<void> {
  const shops = await Shop.find({
    installed: true,
    accessTokenEncrypted: { $nin: ["", null] },
    $or: [{ refreshTokenEncrypted: { $in: ["", null] } }, { refreshTokenEncrypted: { $exists: false } }],
  });
  for (const shop of shops) {
    try {
      await ensureOfflineAccessToken(shop as ShopDoc, config);
      logger.info({ shop: shop.shopDomain }, "migrated shop to an expiring offline token");
    } catch (error) {
      logger.warn({ err: error, shop: shop.shopDomain }, "could not migrate shop offline token");
    }
  }
}

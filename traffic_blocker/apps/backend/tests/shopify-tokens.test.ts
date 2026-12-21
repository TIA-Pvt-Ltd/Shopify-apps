import { describe, expect, it } from "vitest";
import type { AppConfig } from "../src/config.js";
import {
  exchangeOfflineToken,
  exchangeSessionToken,
  migrateOfflineToken,
  refreshOfflineToken,
} from "../src/shopify/admin.js";
import { accessTokenNeedsRefresh, expiresAtFrom, shopHasExpiringToken } from "../src/shopify/tokens.js";

const config = {
  shopifyApiKey: "client-id",
  shopifyApiSecret: "client-secret",
} as AppConfig;

function tokenResponse() {
  return new Response(JSON.stringify({
    access_token: "shpat_expiring",
    refresh_token: "shprt_refresh",
    expires_in: 3600,
    refresh_token_expires_in: 7776000,
    scope: "write_themes",
  }), { status: 200, headers: { "content-type": "application/json" } });
}

function captureFetch(bodies: string[]) {
  return (async (_url: string | URL | Request, init?: RequestInit) => {
    bodies.push(String(init?.body ?? ""));
    return tokenResponse();
  }) as typeof fetch;
}

describe("expiring offline tokens", () => {
  it("requests expiring tokens for session exchange, OAuth, migration, and refresh", async () => {
    const bodies: string[] = [];
    const fetchImpl = captureFetch(bodies);
    await exchangeSessionToken("demo.myshopify.com", "id-token", config, fetchImpl);
    await exchangeOfflineToken("demo.myshopify.com", "auth-code", config, fetchImpl);
    await migrateOfflineToken("demo.myshopify.com", "shpat_legacy", config, fetchImpl);
    await refreshOfflineToken("demo.myshopify.com", "shprt_refresh", config, fetchImpl);
    expect(bodies[0]).toContain("expiring=1");
    expect(bodies[0]).toContain("subject_token=id-token");
    expect(bodies[1]).toContain("expiring=1");
    expect(bodies[1]).toContain("code=auth-code");
    expect(bodies[2]).toContain("expiring=1");
    expect(bodies[2]).toContain("subject_token=shpat_legacy");
    expect(bodies[2]).toContain("urn%3Ashopify%3Aparams%3Aoauth%3Atoken-type%3Aoffline-access-token");
    expect(bodies[3]).toContain("grant_type=refresh_token");
    expect(bodies[3]).toContain("refresh_token=shprt_refresh");
  });

  it("treats a stored token without a refresh token as needing migration", () => {
    expect(shopHasExpiringToken({ refreshTokenEncrypted: "" })).toBe(false);
    expect(accessTokenNeedsRefresh({ refreshTokenEncrypted: "", accessTokenExpiresAt: undefined })).toBe(true);
    const expires = expiresAtFrom(3600, 1_000);
    expect(expires?.getTime()).toBe(1_000 + 3600_000);
    expect(accessTokenNeedsRefresh({
      refreshTokenEncrypted: "encrypted",
      accessTokenExpiresAt: new Date(Date.now() + 30 * 60 * 1000),
    })).toBe(false);
    expect(accessTokenNeedsRefresh({
      refreshTokenEncrypted: "encrypted",
      accessTokenExpiresAt: new Date(Date.now() + 60 * 1000),
    })).toBe(true);
  });

  it("rejects a token response that is still non-expiring", async () => {
    const fetchImpl = (async () => new Response(JSON.stringify({
      access_token: "shpat_legacy",
      scope: "write_themes",
    }), { status: 200, headers: { "content-type": "application/json" } })) as typeof fetch;
    await expect(exchangeSessionToken("demo.myshopify.com", "id-token", config, fetchImpl)).rejects.toThrow(/expiring offline token/);
  });
});

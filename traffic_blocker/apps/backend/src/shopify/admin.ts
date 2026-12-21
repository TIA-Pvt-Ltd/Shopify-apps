import { getConfig, type AppConfig } from "../config.js";

export interface GraphqlResult<T> {
  data?: T;
  errors?: Array<{ message: string }>;
}

export async function shopifyGraphql<T>(
  shop: string,
  accessToken: string,
  query: string,
  variables: Record<string, unknown>,
  config: AppConfig = getConfig(),
  fetchImpl: typeof fetch = fetch,
): Promise<T> {
  const response = await fetchImpl(`https://${shop}/admin/api/${config.shopifyApiVersion}/graphql.json`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-shopify-access-token": accessToken,
    },
    body: JSON.stringify({ query, variables }),
  });
  if (!response.ok) {
    const text = await response.text();
    let detail = "";
    try {
      detail = adminErrorText(JSON.parse(text));
    } catch {
      detail = text.trim().slice(0, 240);
    }
    throw new Error(detail ? `Shopify Admin API returned ${response.status}: ${detail}` : `Shopify Admin API returned ${response.status}`);
  }
  const body = (await response.json()) as GraphqlResult<T>;
  if (body.errors?.length) throw new Error(body.errors.map((error) => error.message).join("; "));
  if (!body.data) throw new Error("Shopify Admin API returned an empty payload");
  return body.data;
}

export function adminErrorText(body: unknown): string {
  if (!body || typeof body !== "object") return "";
  const errors = (body as { errors?: unknown; error_description?: unknown; error?: unknown }).errors;
  if (typeof errors === "string") return errors;
  if (Array.isArray(errors)) {
    return errors.map((error) => (error && typeof error === "object" && "message" in error && typeof error.message === "string" ? error.message : "")).filter(Boolean).join("; ");
  }
  const record = body as { error_description?: unknown; error?: unknown };
  if (typeof record.error_description === "string") return record.error_description;
  if (typeof record.error === "string") return record.error;
  return "";
}

export interface OfflineAccessToken {
  access_token: string;
  scope: string;
  expires_in?: number;
  refresh_token?: string;
  refresh_token_expires_in?: number;
}

async function requestAccessToken(
  shop: string,
  body: URLSearchParams,
  failure: string,
  fetchImpl: typeof fetch,
): Promise<OfflineAccessToken> {
  const response = await fetchImpl(`https://${shop}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body,
  });
  const payload = (await response.json().catch(() => null)) as OfflineAccessToken | { error?: string; error_description?: string } | null;
  if (!response.ok || !payload || !("access_token" in payload) || !payload.access_token) {
    throw new Error(adminErrorText(payload) || `${failure} (${response.status})`);
  }
  return {
    access_token: payload.access_token,
    scope: payload.scope ?? "",
    expires_in: payload.expires_in,
    refresh_token: payload.refresh_token,
    refresh_token_expires_in: payload.refresh_token_expires_in,
  };
}

function requireExpiringToken(token: OfflineAccessToken, failure: string): OfflineAccessToken {
  if (!token.refresh_token || !token.expires_in || token.expires_in <= 0) {
    throw new Error(`${failure}: Shopify did not return an expiring offline token`);
  }
  return token;
}

/** App token for the dev store that owns this app. These tokens already expire. */
export async function requestClientCredentials(shop: string, config: AppConfig, fetchImpl: typeof fetch = fetch): Promise<OfflineAccessToken> {
  return requestAccessToken(
    shop,
    new URLSearchParams({
      grant_type: "client_credentials",
      client_id: config.shopifyApiKey,
      client_secret: config.shopifyApiSecret,
    }),
    "Shopify client credentials failed",
    fetchImpl,
  );
}

export async function exchangeSessionToken(shop: string, sessionToken: string, config: AppConfig, fetchImpl: typeof fetch = fetch): Promise<OfflineAccessToken> {
  const token = await requestAccessToken(
    shop,
    new URLSearchParams({
      client_id: config.shopifyApiKey,
      client_secret: config.shopifyApiSecret,
      grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
      subject_token: sessionToken,
      subject_token_type: "urn:ietf:params:oauth:token-type:id_token",
      requested_token_type: "urn:shopify:params:oauth:token-type:offline-access-token",
      expiring: "1",
    }),
    "Shopify session token exchange failed",
    fetchImpl,
  );
  return requireExpiringToken(token, "Shopify session token exchange failed");
}

export async function exchangeOfflineToken(shop: string, code: string, config: AppConfig, fetchImpl: typeof fetch = fetch): Promise<OfflineAccessToken> {
  const token = await requestAccessToken(
    shop,
    new URLSearchParams({
      client_id: config.shopifyApiKey,
      client_secret: config.shopifyApiSecret,
      code,
      expiring: "1",
    }),
    "Shopify token exchange failed",
    fetchImpl,
  );
  return requireExpiringToken(token, "Shopify token exchange failed");
}

/** Replace a stored non-expiring offline token with an expiring token pair. This invalidates the old token. */
export async function migrateOfflineToken(shop: string, accessToken: string, config: AppConfig, fetchImpl: typeof fetch = fetch): Promise<OfflineAccessToken> {
  const token = await requestAccessToken(
    shop,
    new URLSearchParams({
      client_id: config.shopifyApiKey,
      client_secret: config.shopifyApiSecret,
      grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
      subject_token: accessToken,
      subject_token_type: "urn:shopify:params:oauth:token-type:offline-access-token",
      requested_token_type: "urn:shopify:params:oauth:token-type:offline-access-token",
      expiring: "1",
    }),
    "Shopify offline token migration failed",
    fetchImpl,
  );
  return requireExpiringToken(token, "Shopify offline token migration failed");
}

export async function refreshOfflineToken(shop: string, refreshToken: string, config: AppConfig, fetchImpl: typeof fetch = fetch): Promise<OfflineAccessToken> {
  const token = await requestAccessToken(
    shop,
    new URLSearchParams({
      client_id: config.shopifyApiKey,
      client_secret: config.shopifyApiSecret,
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
    "Shopify token refresh failed",
    fetchImpl,
  );
  return requireExpiringToken(token, "Shopify token refresh failed");
}

const WEBHOOK_MUTATION = `
  mutation webhookSubscriptionCreate($topic: WebhookSubscriptionTopic!, $callbackUrl: URL!) {
    webhookSubscriptionCreate(topic: $topic, webhookSubscription: { callbackUrl: $callbackUrl, format: JSON }) {
      userErrors { field message }
      webhookSubscription { id }
    }
  }
`;

export async function registerWebhooks(shop: string, accessToken: string, config: AppConfig): Promise<void> {
  const callbackUrl = `${config.appUrl}/api/webhooks/shopify`;
  const topics = ["APP_UNINSTALLED", "APP_SCOPES_UPDATE", "APP_SUBSCRIPTIONS_UPDATE", "CUSTOMERS_DATA_REQUEST", "CUSTOMERS_REDACT", "SHOP_REDACT"];
  for (const topic of topics) {
    const data = await shopifyGraphql<{
      webhookSubscriptionCreate: { userErrors: Array<{ message: string }> };
    }>(shop, accessToken, WEBHOOK_MUTATION, { topic, callbackUrl }, config);
    const errors = data.webhookSubscriptionCreate.userErrors.filter((error) => !/already been taken/i.test(error.message));
    if (errors.length > 0) throw new Error(errors.map((error) => error.message).join("; "));
  }
}

const PIXEL_MUTATION = `
  mutation webPixelCreate($settings: JSON!) {
    webPixelCreate(webPixel: { settings: $settings }) {
      userErrors { field message }
      webPixel { id }
    }
  }
`;

export async function activateWebPixel(shop: string, accessToken: string, config: AppConfig): Promise<void> {
  const settings = JSON.stringify({ endpoint: config.appUrl });
  const data = await shopifyGraphql<{
    webPixelCreate: { userErrors: Array<{ message: string }> };
  }>(shop, accessToken, PIXEL_MUTATION, { settings }, config);
  const errors = data.webPixelCreate.userErrors.filter((error) => !/already/i.test(error.message));
  if (errors.length > 0) throw new Error(errors.map((error) => error.message).join("; "));
}

export const SHOP_ID_QUERY = `
  query ShopId {
    shop { id }
  }
`;

const METAFIELDS_SET = `
  mutation metafieldsSet($metafields: [MetafieldsSetInput!]!) {
    metafieldsSet(metafields: $metafields) {
      userErrors { field message }
    }
  }
`;

export async function syncShopMetafields(
  shopDomain: string,
  accessToken: string,
  input: { shopId?: string; enforcementMode?: string },
  config: AppConfig,
): Promise<string> {
  let ownerId = input.shopId?.startsWith("gid://") ? input.shopId : "";
  if (!ownerId) {
    const data = await shopifyGraphql<{ shop: { id: string } }>(shopDomain, accessToken, SHOP_ID_QUERY, {}, config);
    if (!data.shop?.id) throw new Error("Shopify did not return a shop id");
    ownerId = data.shop.id;
  }
  const data = await shopifyGraphql<{ metafieldsSet: { userErrors: Array<{ message: string }> } }>(
    shopDomain,
    accessToken,
    METAFIELDS_SET,
    {
      metafields: [
        { ownerId, namespace: "$app", key: "endpoint", type: "single_line_text_field", value: config.appUrl },
        {
          ownerId,
          namespace: "$app",
          key: "storefront_visibility",
          type: "json",
          value: JSON.stringify({ enforcementMode: input.enforcementMode ?? "shopify_native" }),
        },
      ],
    },
    config,
  );
  const errors = data.metafieldsSet.userErrors;
  if (errors.length > 0) throw new Error(errors.map((error) => error.message).join("; "));
  return ownerId;
}

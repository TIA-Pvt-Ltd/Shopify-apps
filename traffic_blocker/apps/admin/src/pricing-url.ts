const APP_HANDLE = import.meta.env.VITE_SHOPIFY_APP_HANDLE || "bot-blocker-5";

function storeHandle(search: string): string | null {
  const params = new URLSearchParams(search);
  const shop = params.get("shop");
  if (shop) return shop.replace(/\.myshopify\.com$/i, "");
  const host = params.get("host");
  if (!host) return null;
  try {
    const padded = host.replace(/-/g, "+").replace(/_/g, "/");
    const decoded = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
    const match = decoded.match(/store\/([^/?#]+)/);
    return match ? decodeURIComponent(match[1]) : null;
  } catch {
    return null;
  }
}

/** Shopify Admin URL for the hosted Select a plan page. */
export function pricingUrlFromSearch(search: string): string | null {
  const store = storeHandle(search);
  if (!store) return null;
  return `https://admin.shopify.com/store/${encodeURIComponent(store)}/charges/${encodeURIComponent(APP_HANDLE)}/pricing_plans`;
}

/** App Bridge only allows this to leave the iframe. Call it from the document load or a click. */
export function openPricingPlans(pricingUrl: string) {
  window.open(pricingUrl, "_top");
}

import { useLayoutEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { openPricingPlans, pricingUrlFromSearch } from "../pricing-url";

export function BillingPage() {
  const location = useLocation();
  const redirected = useRef(false);
  const returnedFromShopify = new URLSearchParams(location.search).has("plan_handle");
  const pricingUrl = pricingUrlFromSearch(location.search) ?? pricingUrlFromSearch(window.location.search);

  useLayoutEffect(() => {
    if (!pricingUrl || returnedFromShopify || redirected.current) return;
    redirected.current = true;
    openPricingPlans(pricingUrl);
  }, [pricingUrl, returnedFromShopify]);

  return null;
}

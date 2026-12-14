import { Banner } from "@shopify/polaris";
import { useLocation, useNavigate } from "react-router-dom";
import { openPricingPlans, pricingUrlFromSearch } from "./pricing-url";

export function PlanGateBanner({ title, detail }: { title: string; detail: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <Banner
      tone="warning"
      title={title}
      action={{
        content: "View plans",
        onAction: () => {
          const pricingUrl = pricingUrlFromSearch(location.search) ?? pricingUrlFromSearch(window.location.search);
          if (pricingUrl) {
            openPricingPlans(pricingUrl);
            return;
          }
          navigate(`/billing${location.search}`);
        },
      }}
    >
      <p>{detail}</p>
    </Banner>
  );
}

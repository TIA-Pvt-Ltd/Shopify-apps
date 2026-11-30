import { Banner } from "@shopify/polaris";
import { useNavigate, useLocation } from "react-router-dom";

export function PlanGateBanner({ title, detail }: { title: string; detail: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <Banner
      tone="warning"
      title={title}
      action={{
        content: "View plans",
        onAction: () => navigate(`/billing${location.search}`),
      }}
    >
      <p>{detail}</p>
    </Banner>
  );
}

import { Banner } from "@shopify/polaris";

export function PlanGateBanner({ title, detail }: { title: string; detail: string }) {
  return (
    <Banner tone="warning" title={title}>
      <p>{detail}</p>
    </Banner>
  );
}

import { useQuery } from "@tanstack/react-query";
import { Badge, Banner, BlockStack, Box, Button, Card, InlineGrid, InlineStack, Layout, List, Page, SkeletonBodyText, Text } from "@shopify/polaris";
import { useLocation } from "react-router-dom";
import { api } from "../api";

interface BillingSubscription {
  handle: string;
  name: string;
  priceLabel: string;
  interval: string;
  trialEndsAt: string | null;
  cancelAtEndOfCycle: boolean;
  periodEndsAt: string | null;
  pendingHandle: string | null;
  plan: string | null;
}

interface PublishedPlan {
  id: string;
  name: string;
  priceLabel: string;
  trialLabel: string | null;
  features: string[];
}

interface BillingPageData {
  configured: boolean;
  appHandle: string;
  planSelectionPath: string;
  pricingUrl: string;
  message: string | null;
  subscription: BillingSubscription | null;
  plans: PublishedPlan[];
}

function openDistributionPlans(data: BillingPageData) {
  window.open(data.pricingUrl, "_top");
}

function formatWhen(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function BillingPage() {
  const location = useLocation();
  const approvedHandle = new URLSearchParams(location.search).get("plan_handle");
  const query = useQuery({
    queryKey: ["billing"],
    queryFn: () => api<BillingPageData>("/api/v1/billing"),
  });
  const data = query.data;
  const subscription = data?.subscription ?? null;
  const trialEnds = formatWhen(subscription?.trialEndsAt ?? null);
  const trialActive = Boolean(subscription?.trialEndsAt && new Date(subscription.trialEndsAt).getTime() > Date.now());
  const periodEnds = formatWhen(subscription?.periodEndsAt ?? null);

  return (
    <Page
      title="Plans"
      subtitle="Prices, trials, and feature lists are the plans published in Shopify app distribution."
      primaryAction={data ? { content: subscription ? "Change plan" : "Choose a plan", onAction: () => openDistributionPlans(data) } : undefined}
    >
      <Layout>
        <Layout.Section>
          <BlockStack gap="400">
            {query.isLoading ? (
              <Card>
                <SkeletonBodyText lines={6} />
              </Card>
            ) : null}
            {query.isError ? (
              <Banner tone="critical" title={query.error instanceof Error ? query.error.message : "Plans could not be loaded"} />
            ) : null}
            {data?.message ? <Banner tone={data.configured ? "warning" : "info"} title={data.message} /> : null}
            {approvedHandle && subscription && subscription.handle === approvedHandle ? (
              <Banner tone="success" title={`Shopify confirmed the ${subscription.name} plan.`} />
            ) : null}
            {approvedHandle && data && !subscription ? (
              <Banner tone="warning" title="Shopify has not started billing that plan yet." />
            ) : null}

            {subscription ? (
              <Banner tone={trialActive ? "info" : "success"} title={trialActive ? `${subscription.name} trial` : `${subscription.name} is the current plan`}>
                <p>
                  {subscription.priceLabel}
                  {trialActive && trialEnds ? `. Trial ends ${trialEnds}` : ""}
                  {subscription.cancelAtEndOfCycle ? `. Ends ${periodEnds ? `on ${periodEnds}` : "at the end of this billing period"}` : ""}
                  {subscription.pendingHandle ? `. Switches to ${subscription.pendingHandle} next cycle` : ""}.
                </p>
              </Banner>
            ) : null}
            {data && !query.isLoading ? (
              <InlineGrid columns={{ xs: 1, sm: 1, md: 3 }} gap="400">
                {(data.plans ?? []).map((plan) => {
                  const current = subscription?.plan === plan.id || subscription?.handle === plan.id.toLowerCase();
                  return (
                    <Card key={plan.id}>
                      <BlockStack gap="300">
                        <InlineStack align="space-between" blockAlign="center">
                          <Text as="h2" variant="headingMd">{plan.name}</Text>
                          {current ? <Badge tone="success">Current</Badge> : null}
                        </InlineStack>
                        <Text as="p" variant="headingLg">{plan.priceLabel}</Text>
                        {plan.trialLabel ? <Text as="p" tone="subdued">{plan.trialLabel}</Text> : null}
                        <List type="bullet">
                          {plan.features.map((feature) => <List.Item key={feature}>{feature}</List.Item>)}
                        </List>
                        <Box>
                          <Button variant={plan.id === "STARTER" ? "primary" : "secondary"} disabled={current} onClick={() => openDistributionPlans(data)}>
                            {current ? "Current plan" : "Choose plan"}
                          </Button>
                        </Box>
                      </BlockStack>
                    </Card>
                  );
                })}
              </InlineGrid>
            ) : null}
            {data ? (
              <Text as="p" tone="subdued">
                Approving a plan opens Shopify. If that page is missing, set this development store’s language to English so it matches the app listing.
              </Text>
            ) : null}
          </BlockStack>
        </Layout.Section>
      </Layout>
    </Page>
  );
}

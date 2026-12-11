import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge, Banner, BlockStack, Button, Card, InlineStack, Page, Text } from "@shopify/polaris";
import { api } from "../api";
import type { PlanId, PlanLimits } from "@traffic-blocker/shared-types";

interface PlanCard {
  id: PlanId;
  name: string;
  description: string;
  monthlyPrice: number;
  trialDays: number;
  limits: PlanLimits;
}

interface BillingState {
  currentPlan: PlanId;
  status: string;
  trialEndsAt?: string | null;
  shopifyPlanName?: string;
  cancelAtPeriodEnd?: boolean;
  partnerBillingConfigured?: boolean;
  plans: PlanCard[];
}

interface SubscribeResult {
  confirmationUrl: string | null;
  activated?: boolean;
  mode?: "shopify_app_pricing";
  plan?: PlanId;
}

interface FeatureRow {
  label: string;
  value: string;
  included: boolean;
}

function limitLabel(value: number | null): string {
  return value === null ? "Unlimited" : value === 0 ? "Not included" : String(value);
}

function featureRows(limits: PlanLimits): FeatureRow[] {
  return [
    {
      label: "Traffic blocking",
      value: limits.blocking ? "Full blocking" : "Report only",
      included: limits.blocking,
    },
    {
      label: "Country rules",
      value: limitLabel(limits.countryBlocks),
      included: limits.countryBlocks === null || (limits.countryBlocks ?? 0) > 0,
    },
    {
      label: "IP rules",
      value: limitLabel(limits.ipBlocks),
      included: limits.ipBlocks === null || (limits.ipBlocks ?? 0) > 0,
    },
    {
      label: "ASN rules",
      value: limitLabel(limits.asnBlocks),
      included: limits.asnBlocks === null || (limits.asnBlocks ?? 0) > 0,
    },
    {
      label: "Custom rules",
      value: limitLabel(limits.customRules),
      included: limits.customRules === null || (limits.customRules ?? 0) > 0,
    },
    {
      label: "Bot protection",
      value: limits.botProtection === "report" ? "Report only" : limits.botProtection === "basic" ? "Basic" : "Advanced",
      included: true,
    },
    {
      label: "Restriction page",
      value:
        limits.restrictionPage === "none"
          ? "Not included"
          : limits.restrictionPage === "default"
            ? "Default page"
            : "Builder + redirect",
      included: limits.restrictionPage !== "none",
    },
    {
      label: "Analytics history",
      value: `${limits.analyticsRetentionDays} days`,
      included: true,
    },
  ];
}

function planTone(planId: PlanId): "free" | "starter" | "pro" {
  if (planId === "PRO") return "pro";
  if (planId === "STARTER") return "starter";
  return "free";
}

function statusLabel(status: string): string {
  if (status === "trial") return "Trial";
  if (status === "active") return "Active";
  if (status === "cancelled") return "Cancelled";
  if (status === "pending") return "Pending";
  if (status === "inactive") return "Free";
  return status;
}

export function BillingPage({ notify }: { notify: (message: string) => void }) {
  const client = useQueryClient();
  const query = useQuery({ queryKey: ["billing"], queryFn: () => api<BillingState>("/api/v1/billing") });
  const subscribe = useMutation({
    mutationFn: (plan: PlanId) =>
      api<SubscribeResult>("/api/v1/billing/subscribe", {
        method: "POST",
        body: JSON.stringify({ plan }),
      }),
    onSuccess: (result) => {
      if (result.confirmationUrl) {
        window.top?.location.assign(result.confirmationUrl);
        return;
      }
      notify("Shopify did not return a pricing page");
    },
    onError: (error: Error) => notify(error.message),
  });
  const cancel = useMutation({
    mutationFn: () => api<SubscribeResult>("/api/v1/billing/cancel", { method: "POST", body: "{}" }),
    onSuccess: (result) => {
      if (result.confirmationUrl) {
        window.top?.location.assign(result.confirmationUrl);
        return;
      }
      void client.invalidateQueries({ queryKey: ["billing"] });
      void client.invalidateQueries({ queryKey: ["shop"] });
      notify("Shopify did not return a pricing page");
    },
    onError: (error: Error) => notify(error.message),
  });

  const current = query.data?.currentPlan;
  const paid = current === "STARTER" || current === "PRO";
  const plans = query.data?.plans ?? [];
  const currentPlan = useMemo(() => plans.find((plan) => plan.id === current), [plans, current]);

  return (
    <Page
      title="Billing"
      subtitle="Starter is $28/month and Pro is $79/month, each with a 7-day trial. Choosing a plan opens the prices published in Shopify."
    >
      <BlockStack gap="500">
        {query.isError ? (
          <Banner tone="critical" title={query.error instanceof Error ? query.error.message : "Billing could not be loaded"} />
        ) : null}
        {query.data && query.data.partnerBillingConfigured === false ? (
          <Banner tone="warning" title="Shopify plan sync is not configured">
            <p>
              Choosing a plan opens the prices published in Shopify. This server still needs a Partner API token, Partner
              ID, and app GID before that choice can unlock Starter or Pro.
            </p>
          </Banner>
        ) : null}
        {query.data?.cancelAtPeriodEnd ? (
          <Banner tone="info" title="This plan is set to cancel">
            <p>Shopify will keep the current plan until the billing period ends.</p>
          </Banner>
        ) : null}
        <Card>
          <div className="tb-billing-hero">
            <div className="tb-billing-hero-copy">
              <Text as="p" variant="bodySm" tone="subdued">
                Current plan
              </Text>
              <InlineStack gap="200" blockAlign="center" wrap>
                <Text as="h2" variant="headingLg">
                  {currentPlan?.name ?? (query.isLoading ? "Loading…" : current ?? "—")}
                </Text>
                {query.data ? <Badge tone={paid ? "success" : "info"}>{statusLabel(query.data.status)}</Badge> : null}
              </InlineStack>
              <Text as="p" tone="subdued">
                {paid
                  ? "Paid plans unlock blocking, higher quotas, and longer analytics history."
                  : "Free stays report-only. Upgrade when you are ready to block traffic."}
              </Text>
            </div>
            <div className="tb-billing-source">
              <Text as="p" variant="bodySm" tone="subdued">
                Shopify plan
              </Text>
              <Text as="p" variant="bodyMd">
                {query.data?.shopifyPlanName || "None selected"}
              </Text>
            </div>
          </div>
        </Card>

        <div className="tb-plans">
          {plans.map((plan) => {
            const active = plan.id === current;
            const price = plan.monthlyPrice;
            const paidPlan = plan.monthlyPrice > 0;
            const recommended = plan.id === "STARTER";
            const tone = planTone(plan.id);

            return (
              <article
                key={plan.id}
                className={[
                  "tb-plan-card",
                  `tb-plan-card--${tone}`,
                  active ? "is-current" : "",
                  recommended ? "is-recommended" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {recommended ? <div className="tb-plan-ribbon">Most popular</div> : null}

                <div className="tb-plan-card-head">
                  <div className="tb-plan-card-title">
                    <Text as="h3" variant="headingMd">
                      {plan.name}
                    </Text>
                    {active ? <Badge tone="success">Current</Badge> : null}
                  </div>
                  <p className="tb-price">
                    <span className="tb-price-amount">${price}</span>
                    <span className="tb-price-period">{price === 0 ? "forever" : "per month"}</span>
                  </p>
                  <p className="tb-price-note">
                    {plan.trialDays > 0 ? `${plan.trialDays}-day free trial. ` : ""}
                    {plan.description}
                  </p>
                </div>

                <ul className="tb-plan-feature-list">
                  {featureRows(plan.limits).map((row) => (
                    <li key={row.label} className={row.included ? "is-included" : "is-excluded"}>
                      <span className="tb-plan-check" aria-hidden="true">
                        {row.included ? "✓" : "–"}
                      </span>
                      <span className="tb-plan-feature-copy">
                        <strong>{row.label}</strong>
                        <span>{row.value}</span>
                      </span>
                    </li>
                  ))}
                </ul>

                <div className="tb-plan-card-cta">
                  {active ? (
                    <Button fullWidth variant="secondary" disabled>
                      Current plan
                    </Button>
                  ) : paidPlan ? (
                    <Button
                      fullWidth
                      variant={recommended ? "primary" : "secondary"}
                      loading={subscribe.isPending && subscribe.variables === plan.id}
                      onClick={() => subscribe.mutate(plan.id)}
                    >
                      {`Choose ${plan.name} on Shopify`}
                    </Button>
                  ) : (
                    <Button
                      fullWidth
                      variant="secondary"
                      loading={cancel.isPending}
                      disabled={!paid}
                      onClick={() => cancel.mutate()}
                    >
                      {paid ? "Manage on Shopify" : "Current plan"}
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        {!query.isLoading && !query.isError && plans.length === 0 ? (
          <Banner tone="warning" title="No plans available">
            <p>Billing plans could not be loaded from the API.</p>
          </Banner>
        ) : null}

        {/* <Card>
          <BlockStack gap="200">
            <Text as="h2" variant="headingSm">
              How billing works
            </Text>
            <Text as="p" tone="subdued">
              Upgrades open Shopify’s confirmation screen. After approval, quotas and blocking features update
              immediately. Downgrading to Free turns off paid-only rules that exceed Free limits.
            </Text>
          </BlockStack>
        </Card> */}
      </BlockStack>
    </Page>
  );
}

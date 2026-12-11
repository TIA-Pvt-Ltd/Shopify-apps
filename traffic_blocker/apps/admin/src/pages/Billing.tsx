import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge, Banner, BlockStack, Button, Card, InlineStack, Page, Text } from "@shopify/polaris";
import { api } from "../api";
import type { PlanId, PlanLimits } from "@traffic-blocker/shared-types";

interface PlanCard {
  id: PlanId;
  name: string;
  description: string;
  monthlyPrice: number;
  annualPrice: number;
  limits: PlanLimits;
}

interface BillingState {
  currentPlan: PlanId;
  status: string;
  trialEndsAt?: string | null;
  plans: PlanCard[];
  localBillingFallback?: boolean;
}

interface SubscribeResult {
  confirmationUrl: string | null;
  activated?: boolean;
  mode?: "shopify" | "local_test";
  plan?: PlanId;
}

type Interval = "EVERY_30_DAYS" | "ANNUAL";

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
  return status;
}

export function BillingPage({ notify }: { notify: (message: string) => void }) {
  const client = useQueryClient();
  const query = useQuery({ queryKey: ["billing"], queryFn: () => api<BillingState>("/api/v1/billing") });
  const [interval, setInterval] = useState<Interval>("EVERY_30_DAYS");
  const subscribe = useMutation({
    mutationFn: (plan: PlanId) =>
      api<SubscribeResult>("/api/v1/billing/subscribe", {
        method: "POST",
        body: JSON.stringify({ plan, interval }),
      }),
    onSuccess: (result) => {
      if (result.confirmationUrl) {
        window.top?.location.assign(result.confirmationUrl);
        return;
      }
      if (result.activated) {
        void client.invalidateQueries({ queryKey: ["billing"] });
        void client.invalidateQueries({ queryKey: ["shop"] });
        notify(
          result.mode === "local_test"
            ? `${result.plan ?? "Plan"} activated with local test billing`
            : "Plan activated",
        );
        return;
      }
      notify("Shopify did not return a confirmation URL");
    },
    onError: (error: Error) => notify(error.message),
  });
  const cancel = useMutation({
    mutationFn: () => api("/api/v1/billing/cancel", { method: "POST", body: "{}" }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["billing"] });
      void client.invalidateQueries({ queryKey: ["shop"] });
      notify("Moved to Free plan");
    },
    onError: (error: Error) => notify(error.message),
  });

  const annual = interval === "ANNUAL";
  const current = query.data?.currentPlan;
  const paid = current === "STARTER" || current === "PRO";
  const plans = query.data?.plans ?? [];
  const currentPlan = useMemo(() => plans.find((plan) => plan.id === current), [plans, current]);

  return (
    <Page
      title="Billing"
      subtitle="Choose the protection level that matches your store. Changes go through Shopify billing."
    >
      <BlockStack gap="500">
        {query.isError ? (
          <Banner tone="critical" title={query.error instanceof Error ? query.error.message : "Billing could not be loaded"} />
        ) : null}
        {query.data?.localBillingFallback ? (
          <Banner tone="warning" title="Local test billing is enabled">
            <p>
              Shopify only allows the Billing API on apps with public distribution. While{" "}
              <span className="tb-mono">SHOPIFY_BILLING_TEST=true</span>, upgrades activate the plan in this app so you can
              test limits. For live Shopify charges, set distribution to Public in the Partner Dashboard.
            </p>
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
            <div className="tb-billing-toggle" role="group" aria-label="Billing interval">
              <button
                type="button"
                className={interval === "EVERY_30_DAYS" ? "is-active" : undefined}
                onClick={() => setInterval("EVERY_30_DAYS")}
              >
                Monthly
              </button>
              <button
                type="button"
                className={interval === "ANNUAL" ? "is-active" : undefined}
                onClick={() => setInterval("ANNUAL")}
              >
                Annual
                <span className="tb-billing-save">Save ~17%</span>
              </button>
            </div>
          </div>
        </Card>

        <div className="tb-plans">
          {plans.map((plan) => {
            const active = plan.id === current;
            const price = annual ? plan.annualPrice : plan.monthlyPrice;
            const paidPlan = plan.monthlyPrice > 0;
            const recommended = plan.id === "STARTER";
            const tone = planTone(plan.id);
            const monthlyEquivalent = annual && paidPlan ? Math.round(plan.annualPrice / 12) : null;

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
                    <span className="tb-price-period">
                      {price === 0 ? "forever" : annual ? "per year" : "per month"}
                    </span>
                  </p>
                  {monthlyEquivalent !== null ? (
                    <p className="tb-price-note">About ${monthlyEquivalent}/mo billed annually</p>
                  ) : (
                    <p className="tb-price-note">{plan.description}</p>
                  )}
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
                      {`Upgrade to ${plan.name}`}
                    </Button>
                  ) : (
                    <Button
                      fullWidth
                      variant="secondary"
                      loading={cancel.isPending}
                      disabled={!paid}
                      onClick={() => cancel.mutate()}
                    >
                      {paid ? "Downgrade to Free" : "Current plan"}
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

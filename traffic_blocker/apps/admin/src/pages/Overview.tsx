import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  Badge,
  Banner,
  BlockStack,
  Box,
  Button,
  Card,
  Divider,
  InlineStack,
  Layout,
  Page,
  SkeletonBodyText,
  SkeletonDisplayText,
  Text,
} from "@shopify/polaris";
import { io, type Socket } from "socket.io-client";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { api, withQuery } from "../api";
import { DateRangeBar } from "../DateRangeBar";
import { useFilters } from "../filters";
import type { MetricSnapshot, ProtectionStatus } from "@traffic-blocker/shared-types";

type EmbedStatus = "loading" | "active" | "available" | "unavailable" | "unknown";

interface ThemeEmbedActivation {
  handle?: string;
  status?: string;
}

interface ThemeExtensionInfo {
  type?: string;
  activations?: ThemeEmbedActivation[];
}

export function OverviewPage() {
  const filters = useFilters();
  const navigate = useNavigate();
  const location = useLocation();
  const query = useQuery({
    queryKey: ["overview", filters.preset, filters.from, filters.to],
    queryFn: () => api<MetricSnapshot>(withQuery("/api/v1/analytics/overview", { preset: filters.preset, from: filters.from, to: filters.to })),
    placeholderData: keepPreviousData,
  });
  const status = useQuery({ queryKey: ["status"], queryFn: () => api<ProtectionStatus & { geoipConfigured: boolean }>("/api/v1/firewall/status") });
  const shop = useQuery({ queryKey: ["shop"], queryFn: () => api<{ demo: boolean }>("/api/v1/shops/me") });

  useEffect(() => {
    let active = true;
    let socket: Socket | undefined;
    let refreshTimer = 0;
    void (async () => {
      const shopify = (window as Window & { shopify?: { idToken?: () => Promise<string> } }).shopify;
      if (!shopify?.idToken) return;
      const token = await shopify.idToken();
      if (!active) return;
      socket = io({ auth: { token } });
      socket.on("traffic", () => {
        if (!active) return;
        window.clearTimeout(refreshTimer);
        refreshTimer = window.setTimeout(() => {
          if (active) void query.refetch();
        }, 1000);
      });
    })();
    return () => {
      active = false;
      window.clearTimeout(refreshTimer);
      socket?.close();
    };
  }, [query]);

  const metrics = query.data;
  const blockRate = useMemo(() => {
    const observed = metrics?.observedRequests ?? 0;
    if (!observed) return null;
    return Math.round(((metrics?.blockedRequests ?? 0) / observed) * 100);
  }, [metrics]);

  const protectionTone = status.data?.edge.protectionActive ? "success" : "info";
  const protectionLabel = status.data?.edge.protectionActive ? "Edge active" : "Shopify-native";

  return (
    <Page
      title="Overview"
      subtitle="Store traffic and protection posture for the selected range."
      secondaryActions={[
        {
          content: "View traffic analytics",
          onAction: () => navigate(`/analytics${location.search}`),
        },
      ]}
    >
      <Layout>
        <Layout.Section>
          <BlockStack gap="500">
            <DateRangeBar
              trailing={
                blockRate != null && !query.isLoading ? (
                  <InlineStack gap="200" blockAlign="center">
                    <Text as="span" variant="bodySm" tone="subdued">
                      Block rate
                    </Text>
                    <Badge tone={blockRate >= 50 ? "warning" : "success"}>{`${blockRate}%`}</Badge>
                  </InlineStack>
                ) : null
              }
            />

            {shop.data?.demo ? (
              <Banner tone="warning" title="Demo shop">
                <p>These figures were created by the demo seed and are not production traffic.</p>
              </Banner>
            ) : null}

            <ThemeEmbedStatus />

            {status.isError ? (
              <Banner tone="critical" title="Protection status unavailable">
                <p>{status.error instanceof Error ? status.error.message : "Request failed"}</p>
              </Banner>
            ) : (
              <Card>
                <BlockStack gap="300">
                  <InlineStack align="space-between" blockAlign="center" wrap gap="300">
                    <Text as="h2" variant="headingMd">
                      Protection status
                    </Text>
                    {status.isLoading ? (
                      <SkeletonDisplayText size="small" />
                    ) : (
                      <Badge tone={protectionTone}>{protectionLabel}</Badge>
                    )}
                  </InlineStack>
                  {status.isLoading ? (
                    <SkeletonBodyText lines={2} />
                  ) : (
                    <Text as="p" variant="bodyMd" tone="subdued">
                      {status.data?.native.summary ?? "Protection details will appear once status loads."}
                    </Text>
                  )}
                  {status.data && !status.data.geoipConfigured ? (
                    <Banner tone="warning" title="GeoIP is not configured">
                      <p>Country decisions stay unavailable until a GeoLite2 City database is configured on the API.</p>
                    </Banner>
                  ) : null}
                </BlockStack>
              </Card>
            )}

            {query.isError ? (
              <Banner tone="critical" title="Analytics could not be loaded">
                <p>{query.error instanceof Error ? query.error.message : "Request failed"}</p>
              </Banner>
            ) : (
              <BlockStack gap="400">
                <MetricSection
                  title="Traffic"
                  description="Request volume observed by Traffic Blocker in this range."
                  loading={query.isLoading}
                  metrics={[
                    { label: "Observed requests", value: metrics?.observedRequests },
                    { label: "Allowed requests", value: metrics?.allowedRequests },
                    { label: "Blocked requests", value: metrics?.blockedRequests },
                  ]}
                />
              </BlockStack>
            )}
          </BlockStack>
        </Layout.Section>
      </Layout>
    </Page>
  );
}

function ThemeEmbedStatus() {
  const [embedStatus, setEmbedStatus] = useState<EmbedStatus>("loading");

  useEffect(() => {
    const shopify = (window as Window & {
      shopify?: { app?: { extensions?: () => Promise<ThemeExtensionInfo[]> } };
    }).shopify;
    if (!shopify?.app?.extensions) {
      setEmbedStatus("unknown");
      return;
    }
    void shopify.app.extensions()
      .then((extensions) => {
        const theme = extensions.find((extension) => extension.type === "theme_app_extension");
        const embed = theme?.activations?.find((activation) => activation.handle === "traffic-blocker");
        if (embed?.status === "active" || embed?.status === "available" || embed?.status === "unavailable") {
          setEmbedStatus(embed.status);
          return;
        }
        setEmbedStatus("available");
      })
      .catch(() => setEmbedStatus("unknown"));
  }, []);

  const active = embedStatus === "active";
  return (
    <Card>
      <BlockStack gap="300">
        <InlineStack align="space-between" blockAlign="center" wrap gap="300">
          <Text as="h2" variant="headingMd">
            Theme app embed
          </Text>
          {embedStatus === "loading" ? (
            <SkeletonDisplayText size="small" />
          ) : (
            <Badge tone={active ? "success" : "warning"}>{active ? "On" : "Off"}</Badge>
          )}
        </InlineStack>
        {embedStatus === "loading" ? (
          <SkeletonBodyText lines={2} />
        ) : (
          <Text as="p" variant="bodyMd" tone="subdued">
            {active
              ? "The Traffic Blocker embed is active on the published theme."
              : "Turn on the Traffic Blocker app embed so the storefront can ask this app about each visit."}
          </Text>
        )}
        {embedStatus !== "loading" && !active ? (
          <div>
            <Button variant="primary" onClick={openThemeEditor}>
              Turn on app embed
            </Button>
          </div>
        ) : null}
      </BlockStack>
    </Card>
  );
}

function openThemeEditor() {
  const params = new URLSearchParams(window.location.search);
  const shop = params.get("shop") ?? "";
  const apiKey = document.querySelector('meta[name="shopify-api-key"]')?.getAttribute("content") ?? "";
  const path = apiKey
    ? `/admin/themes/current/editor?context=apps&activateAppId=${encodeURIComponent(`${apiKey}/traffic-blocker`)}`
    : "/admin/themes/current/editor?context=apps";
  const url = shop ? `https://${shop}${path}` : `shopify://admin${path}`;
  window.open(url, "_top");
}

function MetricSection({
  title,
  description,
  loading,
  metrics,
}: {
  title: string;
  description: string;
  loading: boolean;
  metrics: Array<{ label: string; value?: number }>;
}) {
  const observed = metrics[0]?.value ?? 0;
  return (
    <Card padding="0">
      <Box padding="400">
        <BlockStack gap="100">
          <Text as="h2" variant="headingMd">
            {title}
          </Text>
          <Text as="p" variant="bodySm" tone="subdued">
            {description}
          </Text>
        </BlockStack>
      </Box>
      <Divider />
      <div className="tb-metric-row">
        {metrics.map((metric, index) => {
          const value = metric.value ?? 0;
          const share = index > 0 && observed > 0 ? Math.round((value / observed) * 100) : null;
          return (
            <div key={metric.label} className="tb-metric-cell">
              <BlockStack gap="200">
                <Text as="p" variant="bodySm" tone="subdued">
                  {metric.label}
                </Text>
                {loading ? (
                  <SkeletonDisplayText size="medium" />
                ) : (
                  <InlineStack gap="200" blockAlign="baseline" wrap>
                    <Text as="p" variant="heading2xl" fontWeight="bold" numeric>
                      {value.toLocaleString()}
                    </Text>
                    {share != null ? (
                      <Badge tone={metric.label.toLowerCase().includes("blocked") ? "warning" : "success"}>
                        {`${share}%`}
                      </Badge>
                    ) : null}
                  </InlineStack>
                )}
              </BlockStack>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

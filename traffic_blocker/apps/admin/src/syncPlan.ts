import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "./api";

interface ReportedSubscription {
  name: string;
  status: string;
}

function approvedPlanHandle(): string | null {
  const handle = new URLSearchParams(window.location.search).get("plan_handle")?.trim();
  return handle || null;
}

/** Read the subscription Shopify is charging, from inside the admin. */
async function readActiveSubscriptions(): Promise<ReportedSubscription[] | null> {
  try {
    const response = await fetch("shopify:admin/api/2026-10/graphql.json", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        query: `{ currentAppInstallation { activeSubscriptions { name status } } }`,
      }),
    });
    if (!response.ok) return null;
    const body = (await response.json()) as {
      data?: { currentAppInstallation?: { activeSubscriptions?: Array<{ name?: string; status?: string }> } };
    };
    const subscriptions = body.data?.currentAppInstallation?.activeSubscriptions;
    if (!Array.isArray(subscriptions)) return null;
    return subscriptions
      .filter((item): item is { name: string; status: string } => typeof item?.name === "string" && typeof item?.status === "string")
      .map((item) => ({ name: item.name, status: item.status }));
  } catch {
    return null;
  }
}

export function useSyncPublishedPlan() {
  const queryClient = useQueryClient();
  useEffect(() => {
    let cancelled = false;
    async function sync() {
      const planHandle = approvedPlanHandle();
      const subscriptions = await readActiveSubscriptions();
      if (cancelled || (!planHandle && !subscriptions)) return;
      await api("/api/v1/shops/plan", {
        method: "PUT",
        body: JSON.stringify({
          ...(planHandle ? { planHandle } : {}),
          ...(subscriptions ? { subscriptions } : {}),
        }),
      });
      if (!cancelled) await queryClient.invalidateQueries({ queryKey: ["shop"] });
    }
    void sync();
    const onVisible = () => {
      if (document.visibilityState === "visible") void sync();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [queryClient]);
}

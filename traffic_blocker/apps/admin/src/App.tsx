import { lazy, Suspense, useState } from "react";
import { Frame, Page, SkeletonBodyText, SkeletonDisplayText, Toast } from "@shopify/polaris";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useSyncPublishedPlan } from "./syncPlan";

const OverviewPage = lazy(() => import("./pages/Overview").then((module) => ({ default: module.OverviewPage })));
const CountriesPage = lazy(() => import("./pages/Countries").then((module) => ({ default: module.CountriesPage })));
const IpPage = lazy(() => import("./pages/Ip").then((module) => ({ default: module.IpPage })));
const AsnPage = lazy(() => import("./pages/Asn").then((module) => ({ default: module.AsnPage })));
const BotsPage = lazy(() => import("./pages/Bots").then((module) => ({ default: module.BotsPage })));
const AnalyticsPage = lazy(() => import("./pages/Analytics").then((module) => ({ default: module.AnalyticsPage })));
const RulesPage = lazy(() => import("./pages/Rules").then((module) => ({ default: module.RulesPage })));
const EventsPage = lazy(() => import("./pages/Events").then((module) => ({ default: module.EventsPage })));
const BlockedPageEditor = lazy(() => import("./pages/BlockedPage").then((module) => ({ default: module.BlockedPageEditor })));
const SettingsPage = lazy(() => import("./pages/Settings").then((module) => ({ default: module.SettingsPage })));
const BillingPage = lazy(() => import("./pages/Billing").then((module) => ({ default: module.BillingPage })));

export function App() {
  const location = useLocation();
  const [toast, setToast] = useState<string | null>(null);
  const search = location.search;
  useSyncPublishedPlan();

  return (
    <Frame>
      <div className="tb-canvas">
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<OverviewPage />} />
            <Route path="/countries" element={<CountriesPage notify={setToast} />} />
            <Route path="/ips" element={<IpPage notify={setToast} />} />
            <Route path="/asns" element={<AsnPage notify={setToast} />} />
            <Route path="/bots" element={<BotsPage notify={setToast} />} />
            <Route path="/analytics" element={<AnalyticsPage />} />
            <Route path="/rules" element={<RulesPage notify={setToast} />} />
            <Route path="/events" element={<EventsPage />} />
            <Route path="/blocked-page" element={<BlockedPageEditor notify={setToast} />} />
            <Route path="/billing" element={<BillingPage />} />
            <Route path="/settings" element={<SettingsPage notify={setToast} />} />
            <Route path="*" element={<Navigate to={"/" + search} replace />} />
          </Routes>
        </Suspense>
      </div>
      {toast ? <Toast content={toast} onDismiss={() => setToast(null)} /> : null}
    </Frame>
  );
}

function RouteFallback() {
  return (
    <Page title="Traffic Blocker">
      <SkeletonDisplayText size="small" />
      <SkeletonBodyText lines={6} />
    </Page>
  );
}

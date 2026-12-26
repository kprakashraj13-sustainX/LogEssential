import React, { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "@/hooks/useAuth";
const DashboardLayout = lazy(() => import("@/layouts/DashboardLayout"));
import { Preferences } from "@/hooks/usePreferences";
import { Link } from "react-router-dom";
const LandingPage = lazy(() => import("@/pages/LandingPage"));
const LoginPage = lazy(() => import("@/pages/LoginPage"));

const AiInsightsPage = lazy(() => import("@/pages/AiInsightsPage"));
const EvidenceVaultPage = lazy(() => import("@/pages/EvidenceVaultPage"));
const IncidentCenterPage = lazy(() => import("@/pages/IncidentCenterPage"));
const LiveLogExplorerPage = lazy(() => import("@/pages/LiveLogExplorerPage"));
const LogUploadPage = lazy(() => import("@/pages/LogUploadPage"));
const OverviewPage = lazy(() => import("@/pages/OverviewPage"));
const ParserStudioPage = lazy(() => import("@/pages/ParserStudioPage"));
const ReportsPage = lazy(() => import("@/pages/ReportsPage"));
const SettingsPage = lazy(() => import("@/pages/SettingsPage"));
const SourceManagementPage = lazy(() => import("@/pages/SourceManagementPage"));
const ThreatIntelligencePage = lazy(
  () => import("@/pages/ThreatIntelligencePage"),
);

class AppBoundary extends React.Component<
  React.PropsWithChildren,
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <main className="empty">
        <h1>Workspace unavailable</h1>
        <p>Reload to reconnect and try this view again.</p>
        <button type="button" onClick={() => location.reload()}>
          Reload
        </button>
      </main>
    ) : (
      this.props.children
    );
  }
}
function RouteLoader() {
  return (
    <div className="empty" role="status">
      Loading…
    </div>
  );
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return <RouteLoader />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

export default function App() {
  return (
    <AppBoundary>
      <Preferences>
        <AuthProvider>
          <Suspense fallback={<RouteLoader />}>
            <BrowserRouter>
              <Routes>
                <Route path="/" element={<LandingPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route
                  element={
                    <ProtectedRoute>
                      <DashboardLayout />
                    </ProtectedRoute>
                  }
                >
                  <Route
                    path="/dashboard"
                    element={
                      <Suspense fallback={<RouteLoader />}>
                        <OverviewPage />
                      </Suspense>
                    }
                  />
                  <Route
                    path="/logs"
                    element={
                      <Suspense fallback={<RouteLoader />}>
                        <LiveLogExplorerPage />
                      </Suspense>
                    }
                  />
                  <Route
                    path="/upload"
                    element={
                      <Suspense fallback={<RouteLoader />}>
                        <LogUploadPage />
                      </Suspense>
                    }
                  />
                  <Route
                    path="/sources"
                    element={
                      <Suspense fallback={<RouteLoader />}>
                        <SourceManagementPage />
                      </Suspense>
                    }
                  />
                  <Route
                    path="/threats"
                    element={
                      <Suspense fallback={<RouteLoader />}>
                        <ThreatIntelligencePage />
                      </Suspense>
                    }
                  />
                  <Route
                    path="/incidents"
                    element={
                      <Suspense fallback={<RouteLoader />}>
                        <IncidentCenterPage />
                      </Suspense>
                    }
                  />
                  <Route
                    path="/parsers"
                    element={
                      <Suspense fallback={<RouteLoader />}>
                        <ParserStudioPage />
                      </Suspense>
                    }
                  />
                  <Route
                    path="/evidence"
                    element={
                      <Suspense fallback={<RouteLoader />}>
                        <EvidenceVaultPage />
                      </Suspense>
                    }
                  />
                  <Route
                    path="/ai-insights"
                    element={
                      <Suspense fallback={<RouteLoader />}>
                        <AiInsightsPage />
                      </Suspense>
                    }
                  />
                  <Route
                    path="/reports"
                    element={
                      <Suspense fallback={<RouteLoader />}>
                        <ReportsPage />
                      </Suspense>
                    }
                  />
                  <Route
                    path="/settings"
                    element={
                      <Suspense fallback={<RouteLoader />}>
                        <SettingsPage />
                      </Suspense>
                    }
                  />
                </Route>
                <Route
                  path="*"
                  element={
                    <main className="empty">
                      <h1>Page not found</h1>
                      <Link className="link" to="/">
                        Return home
                      </Link>
                    </main>
                  }
                />
              </Routes>
            </BrowserRouter>
          </Suspense>
        </AuthProvider>
      </Preferences>
    </AppBoundary>
  );
}

import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { RequireAdmin, RequireAuth, RequireOwner } from './components/RouteGuards';

import { PublicLayout } from './layouts/PublicLayout';
import { HomePage } from './pages/public/HomePage';
import { CollectionsPage } from './pages/public/CollectionsPage';
import { TemplatesPage } from './pages/public/TemplatesPage';
import { FeaturesPage } from './pages/public/FeaturesPage';
import { PricingPage } from './pages/public/PricingPage';
import { AboutPage } from './pages/public/AboutPage';
import { AuthPage } from './pages/public/AuthPage';

import { DashboardLayout } from './layouts/DashboardLayout';
import { DashboardOverviewPage } from './pages/dashboard/DashboardOverviewPage';
import { MyAlbumsPage } from './pages/dashboard/MyAlbumsPage';
import { CreateAlbumPage } from './pages/dashboard/CreateAlbumPage';
import { MyTemplatesPage } from './pages/dashboard/MyTemplatesPage';
import { ImageLibraryPage } from './pages/dashboard/ImageLibraryPage';
import { ExportHistoryPage } from './pages/dashboard/ExportHistoryPage';
import { AccountSettingsPage } from './pages/dashboard/AccountSettingsPage';
import { BillingPage } from './pages/dashboard/BillingPage';
import { StudioBrandingPage } from './pages/dashboard/StudioBrandingPage';
import { NotificationsPage } from './pages/dashboard/NotificationsPage';

import { EditorFoundationPage } from './pages/editor/EditorFoundationPage';
import { DemoLibraryPage } from './pages/public/DemoLibraryPage';

import { AdminLayout } from './layouts/AdminLayout';
import { AdminOverviewPage } from './pages/admin/AdminOverviewPage';
import { AdminUsersPage } from './pages/admin/AdminUsersPage';
import { AdminPlansPage } from './pages/admin/AdminPlansPage';
import { AdminTransactionsPage } from './pages/admin/AdminTransactionsPage';
import { AdminTemplatesPage } from './pages/admin/AdminTemplatesPage';
import { AdminProjectsPage } from './pages/admin/AdminProjectsPage';
import { AdminSettingsPage } from './pages/admin/AdminSettingsPage';

import { OwnerLayout } from './layouts/OwnerLayout';
import { OwnerOverviewPage } from './pages/owner/OwnerOverviewPage';
import { OwnerPricingPage } from './pages/owner/OwnerPricingPage';
import { OwnerSubscriptionsPage } from './pages/owner/OwnerSubscriptionsPage';
import { OwnerCustomersPage } from './pages/owner/OwnerCustomersPage';
import { OwnerEntitlementsPage } from './pages/owner/OwnerEntitlementsPage';
import { OwnerAiCreditsPage } from './pages/owner/OwnerAiCreditsPage';
import { OwnerTransactionsPage } from './pages/owner/OwnerTransactionsPage';
import { OwnerAuditLogsPage } from './pages/owner/OwnerAuditLogsPage';
import { OwnerSettingsPage } from './pages/owner/OwnerSettingsPage';

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* A. PUBLIC WEBSITE */}
            <Route element={<PublicLayout />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/collections" element={<CollectionsPage />} />
              <Route path="/templates" element={<TemplatesPage />} />
              <Route path="/features" element={<FeaturesPage />} />
              <Route path="/pricing" element={<PricingPage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/auth" element={<AuthPage />} />
            </Route>

            {/* B. USER DASHBOARD */}
            <Route
              path="/dashboard"
              element={
                <RequireAuth>
                  <DashboardLayout />
                </RequireAuth>
              }
            >
              <Route index element={<DashboardOverviewPage />} />
              <Route path="albums" element={<MyAlbumsPage />} />
              <Route path="new" element={<CreateAlbumPage />} />
              <Route path="templates" element={<MyTemplatesPage />} />
              <Route path="library" element={<ImageLibraryPage />} />
              <Route path="exports" element={<ExportHistoryPage />} />
              <Route path="billing" element={<BillingPage />} />
              <Route path="branding" element={<StudioBrandingPage />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="settings" element={<AccountSettingsPage />} />
            </Route>

            {/* C. ALBUM EDITOR & STUDIO LIBRARY PREVIEW */}
            <Route path="/library/demo" element={<DemoLibraryPage />} />
            <Route
              path="/editor/demo"
              element={<EditorFoundationPage forcedProjectId="demo" />}
            />
            <Route
              path="/editor/:projectId"
              element={
                <RequireAuth>
                  <EditorFoundationPage />
                </RequireAuth>
              }
            />

            {/* D. ADMIN DASHBOARD */}
            <Route
              path="/admin"
              element={
                <RequireAdmin>
                  <AdminLayout />
                </RequireAdmin>
              }
            >
              <Route index element={<AdminOverviewPage />} />
              <Route path="users" element={<AdminUsersPage />} />
              <Route path="plans" element={<AdminPlansPage />} />
              <Route path="transactions" element={<AdminTransactionsPage />} />
              <Route path="templates" element={<AdminTemplatesPage />} />
              <Route path="projects" element={<AdminProjectsPage />} />
              <Route path="settings" element={<AdminSettingsPage />} />
            </Route>

            {/* E. PLATFORM OWNER CONTROL CENTER (STRICTLY OWNER ROLE ONLY) */}
            <Route
              path="/owner"
              element={
                <RequireOwner>
                  <OwnerLayout />
                </RequireOwner>
              }
            >
              <Route index element={<OwnerOverviewPage />} />
              <Route path="pricing" element={<OwnerPricingPage />} />
              <Route path="subscriptions" element={<OwnerSubscriptionsPage />} />
              <Route path="customers" element={<OwnerCustomersPage />} />
              <Route path="entitlements" element={<OwnerEntitlementsPage />} />
              <Route path="ai-credits" element={<OwnerAiCreditsPage />} />
              <Route path="transactions" element={<OwnerTransactionsPage />} />
              <Route path="audit-logs" element={<OwnerAuditLogsPage />} />
              <Route path="settings" element={<OwnerSettingsPage />} />
            </Route>

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}

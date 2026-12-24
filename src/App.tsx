import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { RequireAuth } from './components/RouteGuards';

import { PublicLayout } from './layouts/PublicLayout';
import { HomePage } from './pages/public/HomePage';
import { CollectionsPage } from './pages/public/CollectionsPage';
import { TemplatesPage } from './pages/public/TemplatesPage';
import { FeaturesPage } from './pages/public/FeaturesPage';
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
import { StudioBrandingPage } from './pages/dashboard/StudioBrandingPage';

import { EditorFoundationPage } from './pages/editor/EditorFoundationPage';
import { DemoLibraryPage } from './pages/public/DemoLibraryPage';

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
              <Route path="/about" element={<AboutPage />} />
              <Route path="/auth" element={<AuthPage />} />
            </Route>

            {/* B. PERSONAL STUDIO DASHBOARD */}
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
              <Route path="branding" element={<StudioBrandingPage />} />
              <Route path="settings" element={<AccountSettingsPage />} />
              <Route path="billing" element={<Navigate to="/dashboard" replace />} />
              <Route path="notifications" element={<Navigate to="/dashboard" replace />} />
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

            {/* Legacy commercial/admin/owner routes redirect cleanly */}
            <Route path="/pricing" element={<Navigate to="/dashboard" replace />} />
            <Route path="/owner/*" element={<Navigate to="/dashboard" replace />} />
            <Route path="/admin/*" element={<Navigate to="/dashboard" replace />} />

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}

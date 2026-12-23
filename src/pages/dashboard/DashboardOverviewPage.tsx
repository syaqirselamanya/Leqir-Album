import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpRight, Copy, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  createAlbumProject,
  deleteAlbumProject,
  duplicateAlbumProject,
  listUserExportJobs,
  listUserMediaAssets,
  listUserProjects,
} from '../../services/firestoreService';
import type { AlbumProject, ExportJob } from '../../types/album';
import { formatPhysicalDimensions } from '../../utils/albumGeometry';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useCommerceStore } from '../../store/commerceStore';
import {
  formatMalaysiaDateTime,
  formatMyr,
  formatStorageBytes,
} from '../../features/commerce/entitlementEngine';

export function DashboardOverviewPage() {
  const { user, profile } = useAuth();
  const { me, syncUsage } = useCommerceStore();
  const navigate = useNavigate();

  const [projects, setProjects] = useState<AlbumProject[]>([]);
  const [exports, setExports] = useState<ExportJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AlbumProject | null>(null);

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const [projList, exportList, assets] = await Promise.all([
        listUserProjects(user.uid),
        listUserExportJobs(user.uid),
        listUserMediaAssets(user.uid).catch(() => []),
      ]);
      setProjects(projList);
      setExports(exportList);

      const activeProjectsCount = projList.filter((p) => p.status !== 'archived').length;
      const storedFilesCount = assets.filter((a) => !a.isTrashed).length;
      const storageBytesUsed = assets
        .filter((a) => !a.isTrashed)
        .reduce((sum, a) => sum + (a.fileSizeBytes || 0), 0);

      void syncUsage({ activeProjectsCount, storedFilesCount, storageBytesUsed });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard data.');
    } finally {
      setLoading(false);
    }
  }, [user, syncUsage]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreateSampleAlbum = async () => {
    if (!user) return;
    setBusyAction('sample');
    setError(null);
    try {
      const created = await createAlbumProject(
        user.uid,
        {
          title: 'Sample — Villa Aurelia Wedding Monograph',
          category: 'Wedding',
          preset: 'square-12x12',
          widthIn: 12,
          heightIn: 12,
          unit: profile?.defaultUnit ?? 'in',
          bleedIn: profile?.defaultBleedIn ?? 0.125,
          safeMarginIn: 0.375,
          targetDpi: 300,
          pageCount: 16,
          designMethod: 'template',
          templateId: 'wedding-minimalist-editorial',
        },
        { isSample: true }
      );
      navigate(`/editor/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create sample album.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDuplicate = async (project: AlbumProject) => {
    if (!user) return;
    setBusyAction(`dup_${project.id}`);
    try {
      await duplicateAlbumProject(user.uid, project.id);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to duplicate project.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyAction(`del_${deleteTarget.id}`);
    try {
      await deleteAlbumProject(deleteTarget.id);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete project.');
    } finally {
      setBusyAction(null);
    }
  };

  const ent = me?.entitlements;
  const sub = me?.subscription;
  const latestInvoice = me?.invoices[0] ?? null;

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 pb-8 mb-8 border-b border-[#E8E0D6]">
        <div>
          <p className="text-xs tracking-[0.18em] text-[#66615A] mb-2">Studio Overview</p>
          <h1 className="font-serif text-4xl font-normal text-[#292826]">
            Welcome back, {profile?.displayName?.split(' ')[0] || 'Photographer'}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
          <Link
            to="/dashboard/billing"
            className="inline-flex items-center gap-1.5 px-4 py-3 border border-[#292826]/25 text-xs text-[#292826] hover:border-[#292826] transition-colors whitespace-nowrap"
          >
            <span>Manage Plan & Credits</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
          <Link
            to="/dashboard/new"
            className="inline-flex items-center gap-2 px-6 py-3 bg-[#292826] text-white text-sm hover:bg-[#3f3d3a] transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Create New Album
          </Link>
        </div>
      </div>

      {error && (
        <div role="alert" className="mb-8 p-4 bg-white border border-[#8F352E]/40 text-sm text-[#8F352E]">
          {error}
        </div>
      )}

      {/* Commercial Plan & Live Server-Verified Usage Meters */}
      {ent && (
        <section className="bg-white border border-[#E8E0D6] p-6 md:p-8 mb-10">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 mb-6 border-b border-[#E8E0D6]">
            <div>
              <p className="text-[11px] uppercase tracking-[0.16em] text-[#66615A] mb-1">
                Active Subscription · Server Verified
              </p>
              <div className="flex flex-wrap items-baseline gap-3">
                <h2 className="font-serif text-3xl text-[#292826]">{ent.effectivePlanName} Plan</h2>
                <span className="font-mono text-xs uppercase text-[#66615A]">
                  Status: {ent.subscriptionStatus}
                </span>
                {sub?.currentPeriodEnd && (
                  <span className="text-xs text-[#66615A]">
                    · Renews/Ends {formatMalaysiaDateTime(sub.currentPeriodEnd)}
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {ent.features.studioBranding && (
                <Link
                  to="/dashboard/branding"
                  className="px-4 py-2 border border-[#E8E0D6] text-xs text-[#292826] hover:border-[#292826]"
                >
                  Studio Branding
                </Link>
              )}
              <Link
                to="/dashboard/billing"
                className="px-4 py-2 bg-[#292826] text-white text-xs hover:bg-[#3f3d3a]"
              >
                {ent.isPaidPlan ? 'Billing & Passes' : 'Upgrade Plan'}
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {/* Active Projects Quota */}
            <div>
              <div className="flex items-baseline justify-between text-xs mb-2">
                <span className="text-[#66615A]">Active Albums</span>
                <span className="font-mono tabular-nums text-[#292826]">
                  {ent.usage.activeProjectsCount} /{' '}
                  {ent.quotas.maxActiveProjects === -1 ? '∞' : ent.quotas.maxActiveProjects}
                </span>
              </div>
              <div className="h-1.5 bg-[#E8E0D6]">
                <div
                  className={`h-full ${
                    ent.usage.projectsPercent >= 90 ? 'bg-[#8F352E]' : 'bg-[#292826]'
                  }`}
                  style={{ width: `${Math.min(100, ent.usage.projectsPercent)}%` }}
                />
              </div>
            </div>

            {/* Storage Quota */}
            <div>
              <div className="flex items-baseline justify-between text-xs mb-2">
                <span className="text-[#66615A]">Cloud Storage</span>
                <span className="font-mono tabular-nums text-[#292826]">
                  {formatStorageBytes(ent.usage.storageBytesUsed)} /{' '}
                  {formatStorageBytes(ent.quotas.maxStorageBytes)}
                </span>
              </div>
              <div className="h-1.5 bg-[#E8E0D6]">
                <div
                  className={`h-full ${
                    ent.usage.storagePercent >= 85 ? 'bg-[#8F352E]' : 'bg-[#292826]'
                  }`}
                  style={{ width: `${Math.min(100, ent.usage.storagePercent)}%` }}
                />
              </div>
            </div>

            {/* AI Credits Balance */}
            <div>
              <div className="flex items-baseline justify-between text-xs mb-2">
                <span className="text-[#66615A]">AI Assistant Credits</span>
                <span className="font-mono tabular-nums text-[#292826]">
                  {ent.aiCreditsRemaining} / {ent.aiCreditsTotalPool} left
                </span>
              </div>
              <div className="h-1.5 bg-[#E8E0D6]">
                <div
                  className="h-full bg-[#8B7355]"
                  style={{
                    width: `${
                      ent.aiCreditsTotalPool > 0
                        ? Math.min(100, Math.round((ent.aiCreditsRemaining / ent.aiCreditsTotalPool) * 100))
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>

            {/* PDF Exports & Passes */}
            <div>
              <div className="flex items-baseline justify-between text-xs mb-2">
                <span className="text-[#66615A]">PDF Exports (This Month)</span>
                <span className="font-mono tabular-nums text-[#292826]">
                  {ent.usage.pdfExportsThisPeriod} /{' '}
                  {ent.quotas.monthlyPdfExports === -1 ? '∞' : ent.quotas.monthlyPdfExports}
                </span>
              </div>
              <p className="text-[11px] text-[#66615A]">
                {ent.features.highResPrintPdf300Dpi
                  ? '300 DPI Print PDF Unlocked'
                  : ent.availableHighResExportPasses > 0
                  ? `${ent.availableHighResExportPasses} Print Pass(es) Ready`
                  : ent.features.watermarkFreeDigitalPdf
                  ? 'Digital PDF Unlocked'
                  : 'Free Proof (Watermarked)'}
              </p>
            </div>
          </div>

          {latestInvoice && (
            <div className="mt-6 pt-4 border-t border-[#E8E0D6] flex flex-wrap items-center justify-between gap-2 text-xs text-[#66615A]">
              <span>
                Latest Invoice: <strong className="text-[#292826]">{latestInvoice.invoiceNumber}</strong>{' '}
                · {latestInvoice.description} · {formatMyr(latestInvoice.amountSen)}
              </span>
              <Link to="/dashboard/billing" className="text-[#292826] underline underline-offset-4">
                View Billing & Invoices
              </Link>
            </div>
          )}
        </section>
      )}

      {/* Recent Projects Section */}
      <div className="flex items-center justify-between gap-4 mb-6">
        <h2 className="font-serif text-2xl text-[#292826]">Recent Album Projects</h2>
        {projects.length > 0 && (
          <Link
            to="/dashboard/albums"
            className="text-xs text-[#66615A] hover:text-[#292826] underline underline-offset-4"
          >
            View all albums ({projects.length})
          </Link>
        )}
      </div>

      {loading ? (
        <div className="bg-white border border-[#E8E0D6] p-12 text-center text-sm text-[#66615A]">
          Loading your album projects from Cloud Firestore...
        </div>
      ) : projects.length === 0 ? (
        <div className="bg-white border border-[#E8E0D6] p-12 md:p-16 text-center">
          <p className="font-serif text-3xl text-[#292826] mb-3">Your publishing shelf is empty</p>
          <p className="text-sm text-[#66615A] max-w-md mx-auto leading-relaxed mb-8">
            Begin a fresh photobook with your exact physical dimensions, or generate a clearly
            marked sample monograph to explore the structured page model.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <Link
              to="/dashboard/new"
              className="px-6 py-3 bg-[#292826] text-white text-sm hover:bg-[#3f3d3a] transition-colors"
            >
              Create New Album
            </Link>
            <button
              type="button"
              onClick={handleCreateSampleAlbum}
              disabled={busyAction === 'sample'}
              className="px-6 py-3 border border-[#292826]/25 text-sm text-[#292826] hover:border-[#292826] transition-colors cursor-pointer disabled:opacity-50"
            >
              {busyAction === 'sample' ? 'Creating Sample...' : 'Create Sample Demonstration Album'}
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 mb-12">
          {projects.slice(0, 6).map((project) => (
            <article
              key={project.id}
              className="bg-white border border-[#E8E0D6] flex flex-col justify-between"
            >
              <Link to={`/editor/${project.id}`} className="block p-6 group">
                <div
                  className="aspect-[4/3] border border-[#292826]/10 mb-5 flex flex-col items-center justify-center p-6 text-center transition-opacity group-hover:opacity-90"
                  style={{ backgroundColor: project.coverBackgroundColor || '#F7F4EF' }}
                >
                  <p className="font-serif text-xl text-[#292826] line-clamp-2">{project.title}</p>
                  <p className="font-mono text-[11px] text-[#66615A] mt-2">
                    {formatPhysicalDimensions(project.dimensions)}
                  </p>
                </div>

                <p className="text-xs text-[#66615A] mb-1">
                  {project.category} <span aria-hidden="true">·</span> {project.pageCount} pages{' '}
                  <span aria-hidden="true">·</span>{' '}
                  <span className="capitalize">{project.status}</span>
                  {project.isSample ? ' · Sample Demonstration' : ''}
                </p>
                <h3 className="font-serif text-2xl text-[#292826] truncate group-hover:underline underline-offset-4">
                  {project.title}
                </h3>
              </Link>

              <div className="px-6 py-3.5 border-t border-[#E8E0D6] flex items-center justify-between gap-2 bg-[#F7F4EF]/60">
                <Link
                  to={`/editor/${project.id}`}
                  className="text-xs font-medium text-[#292826] hover:underline underline-offset-4"
                >
                  Open Editor
                </Link>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleDuplicate(project)}
                    disabled={busyAction === `dup_${project.id}`}
                    aria-label={`Duplicate ${project.title}`}
                    className="p-1.5 text-[#66615A] hover:text-[#292826] cursor-pointer disabled:opacity-40"
                    title="Duplicate project"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(project)}
                    aria-label={`Delete ${project.title}`}
                    className="p-1.5 text-[#66615A] hover:text-[#8F352E] cursor-pointer"
                    title="Delete project"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Recent Exports Overview */}
      {exports.length > 0 && (
        <section className="pt-8 border-t border-[#E8E0D6]">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-serif text-2xl text-[#292826]">Recent PDF Exports</h2>
            <Link
              to="/dashboard/exports"
              className="text-xs text-[#66615A] hover:text-[#292826] underline underline-offset-4"
            >
              View Export History
            </Link>
          </div>
          <div className="bg-white border border-[#E8E0D6] divide-y divide-[#E8E0D6]">
            {exports.slice(0, 4).map((job) => (
              <div
                key={job.id}
                className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-4 text-xs"
              >
                <div>
                  <p className="font-medium text-[#292826]">{job.projectTitle}</p>
                  <p className="text-[#66615A] font-mono text-[11px]">
                    {job.quality === 'print-300dpi' ? '300 DPI Print' : 'Digital PDF'} ·{' '}
                    {job.pageCount} sheets
                  </p>
                </div>
                <span className="font-mono uppercase text-[11px] text-[#66615A]">{job.status}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete album project?"
        description={`This permanently removes "${deleteTarget?.title ?? ''}" and all of its saved pages from Cloud Firestore.`}
        confirmLabel="Delete Album"
        destructive
        busy={Boolean(deleteTarget && busyAction === `del_${deleteTarget.id}`)}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

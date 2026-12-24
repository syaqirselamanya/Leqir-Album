import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Copy, Plus, Trash2 } from 'lucide-react';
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

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(1)} MB`;
}

export function DashboardOverviewPage() {
  const { user, profile } = useAuth();
  const navigate = useNavigate();

  const [projects, setProjects] = useState<AlbumProject[]>([]);
  const [exports, setExports] = useState<ExportJob[]>([]);
  const [photoCount, setPhotoCount] = useState(0);
  const [storageBytes, setStorageBytes] = useState(0);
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
      const activeAssets = assets.filter((a) => !a.isTrashed);
      setPhotoCount(activeAssets.length);
      setStorageBytes(activeAssets.reduce((sum, a) => sum + (a.fileSizeBytes || 0), 0));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard data.');
    } finally {
      setLoading(false);
    }
  }, [user]);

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

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 pb-8 mb-8 border-b border-[#E8E0D6]">
        <div>
          <p className="text-xs tracking-[0.18em] text-[#66615A] mb-2">Personal Studio Overview</p>
          <h1 className="font-serif text-4xl font-normal text-[#292826]">
            Welcome back, {profile?.displayName?.split(' ')[0] || 'Syaqir'}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
          <Link
            to="/dashboard/branding"
            className="px-4 py-3 border border-[#292826]/25 text-xs text-[#292826] hover:border-[#292826] transition-colors whitespace-nowrap"
          >
            Studio Branding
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

      {/* Personal Studio Summary Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-10">
        <div className="bg-white border border-[#E8E0D6] p-5">
          <p className="text-[11px] uppercase tracking-[0.14em] text-[#66615A] mb-1">Albums</p>
          <p className="font-serif text-3xl text-[#292826]">{projects.length}</p>
        </div>
        <div className="bg-white border border-[#E8E0D6] p-5">
          <p className="text-[11px] uppercase tracking-[0.14em] text-[#66615A] mb-1">Library Photos</p>
          <p className="font-serif text-3xl text-[#292826]">{photoCount}</p>
        </div>
        <div className="bg-white border border-[#E8E0D6] p-5">
          <p className="text-[11px] uppercase tracking-[0.14em] text-[#66615A] mb-1">Storage Used</p>
          <p className="font-serif text-3xl text-[#292826]">{formatBytes(storageBytes)}</p>
        </div>
        <div className="bg-white border border-[#E8E0D6] p-5">
          <p className="text-[11px] uppercase tracking-[0.14em] text-[#66615A] mb-1">PDF Exports</p>
          <p className="font-serif text-3xl text-[#292826]">{exports.length}</p>
        </div>
      </section>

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
            Begin a fresh photobook with your exact physical dimensions, or generate a sample
            monograph to explore the structured page editor.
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

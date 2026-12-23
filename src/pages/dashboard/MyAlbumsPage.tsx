import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, Plus, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  deleteAlbumProject,
  duplicateAlbumProject,
  listUserProjects,
} from '../../services/firestoreService';
import { ALBUM_CATEGORIES, type AlbumCategory, type AlbumProject } from '../../types/album';
import { formatPhysicalDimensions } from '../../utils/albumGeometry';
import { ConfirmDialog } from '../../components/ConfirmDialog';

export function MyAlbumsPage() {
  const { user } = useAuth();
  const [projects, setProjects] = useState<AlbumProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | AlbumCategory>('All');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AlbumProject | null>(null);

  const loadProjects = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const list = await listUserProjects(user.uid);
      setProjects(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch your albums.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
      if (q && !p.title.toLowerCase().includes(q) && !p.category.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [projects, search, categoryFilter]);

  const handleDuplicate = async (project: AlbumProject) => {
    if (!user) return;
    setBusyId(project.id);
    try {
      await duplicateAlbumProject(user.uid, project.id);
      await loadProjects();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to duplicate project.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      await deleteAlbumProject(deleteTarget.id);
      setDeleteTarget(null);
      await loadProjects();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete project.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 pb-8 mb-8 border-b border-[#E8E0D6]">
        <div>
          <p className="text-xs tracking-[0.18em] text-[#66615A] mb-2">Project Archive</p>
          <h1 className="font-serif text-4xl font-normal text-[#292826]">My Albums</h1>
        </div>
        <Link
          to="/dashboard/new"
          className="inline-flex items-center gap-2 px-6 py-3 bg-[#292826] text-white text-sm hover:bg-[#3f3d3a] transition-colors whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Create New Album
        </Link>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 mb-8">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#66615A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <label htmlFor="album-search" className="sr-only">
            Search albums
          </label>
          <input
            id="album-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by album title or category..."
            className="w-full bg-white border border-[#E8E0D6] pl-10 pr-4 py-2.5 text-sm text-[#292826] placeholder:text-[#A9A39B] focus:border-[#292826] outline-none"
          />
        </div>

        <div className="flex items-center gap-3">
          <label htmlFor="album-category-filter" className="text-xs text-[#66615A]">
            Category
          </label>
          <select
            id="album-category-filter"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'All' | AlbumCategory)}
            className="bg-white border border-[#E8E0D6] px-3 py-2.5 text-sm text-[#292826]"
          >
            <option value="All">All Categories</option>
            {ALBUM_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div role="alert" className="mb-6 p-4 bg-white border border-[#8F352E]/40 text-sm text-[#8F352E]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="bg-white border border-[#E8E0D6] p-12 text-center text-sm text-[#66615A]">
          Loading your albums...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-[#E8E0D6] p-12 text-center">
          <p className="font-serif text-2xl text-[#292826] mb-2">
            {projects.length === 0 ? 'No albums created yet' : 'No albums match your filter'}
          </p>
          <p className="text-sm text-[#66615A] mb-6">
            {projects.length === 0
              ? 'Start your first photobook project with exact physical print dimensions.'
              : 'Clear your search query or choose another category.'}
          </p>
          <Link
            to="/dashboard/new"
            className="inline-block px-6 py-2.5 bg-[#292826] text-white text-sm"
          >
            Create New Album
          </Link>
        </div>
      ) : (
        <div className="bg-white border border-[#E8E0D6] overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E8E0D6] text-xs text-[#66615A]">
                <th className="py-3.5 px-6 font-medium">Album Title</th>
                <th className="py-3.5 px-4 font-medium">Category</th>
                <th className="py-3.5 px-4 font-medium">Dimensions</th>
                <th className="py-3.5 px-4 font-medium">Pages</th>
                <th className="py-3.5 px-4 font-medium">Status</th>
                <th className="py-3.5 px-6 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E0D6] text-sm">
              {filtered.map((project) => (
                <tr key={project.id} className="hover:bg-[#F7F4EF]/60 transition-colors">
                  <td className="py-4 px-6">
                    <Link
                      to={`/editor/${project.id}`}
                      className="font-serif text-xl text-[#292826] hover:underline underline-offset-4 block"
                    >
                      {project.title}
                    </Link>
                    {project.isSample && (
                      <span className="text-xs text-[#66615A]">Sample Demonstration Data</span>
                    )}
                  </td>
                  <td className="py-4 px-4 text-[#66615A]">{project.category}</td>
                  <td className="py-4 px-4 font-mono tabular-nums text-xs text-[#292826]">
                    {formatPhysicalDimensions(project.dimensions)}
                  </td>
                  <td className="py-4 px-4 font-mono tabular-nums text-xs text-[#292826]">
                    {project.pageCount}
                  </td>
                  <td className="py-4 px-4 text-xs capitalize text-[#66615A]">{project.status}</td>
                  <td className="py-4 px-6">
                    <div className="flex items-center justify-end gap-3">
                      <Link
                        to={`/editor/${project.id}`}
                        className="text-xs font-medium text-[#292826] hover:underline underline-offset-4 whitespace-nowrap"
                      >
                        Open
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleDuplicate(project)}
                        disabled={busyId === project.id}
                        aria-label={`Duplicate ${project.title}`}
                        className="p-1.5 text-[#66615A] hover:text-[#292826] cursor-pointer disabled:opacity-40"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(project)}
                        disabled={busyId === project.id}
                        aria-label={`Delete ${project.title}`}
                        className="p-1.5 text-[#66615A] hover:text-[#8F352E] cursor-pointer disabled:opacity-40"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete album project?"
        description={`"${deleteTarget?.title ?? ''}" and all of its structured pages will be permanently deleted.`}
        confirmLabel="Delete Album"
        destructive
        busy={Boolean(deleteTarget && busyId === deleteTarget.id)}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

import { useEffect, useState } from 'react';
import { listAllProjectsAdmin } from '../../services/firestoreService';
import type { AlbumProject } from '../../types/album';
import { formatPhysicalDimensions } from '../../utils/albumGeometry';

export function AdminProjectsPage() {
  const [projects, setProjects] = useState<AlbumProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listAllProjectsAdmin()
      .then(setProjects)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load projects.'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div>
      <div className="pb-8 mb-8 border-b border-[#E8E0D6]">
        <p className="text-xs tracking-[0.18em] text-[#66615A] mb-2">Platform Oversight</p>
        <h1 className="font-serif text-4xl font-normal text-[#292826]">Project Overview</h1>
      </div>

      {error && (
        <div role="alert" className="mb-6 p-4 bg-white border border-[#8F352E]/40 text-sm text-[#8F352E]">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-[#66615A]">Loading projects...</p>
      ) : projects.length === 0 ? (
        <div className="bg-white border border-[#E8E0D6] p-10 text-sm text-[#66615A]">
          No projects exist in Firestore yet.
        </div>
      ) : (
        <div className="bg-white border border-[#E8E0D6] overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#E8E0D6] text-xs text-[#66615A]">
                <th className="py-3.5 px-6 font-medium">Title</th>
                <th className="py-3.5 px-4 font-medium">Category</th>
                <th className="py-3.5 px-4 font-medium">Dimensions</th>
                <th className="py-3.5 px-4 font-medium">Pages</th>
                <th className="py-3.5 px-4 font-medium">Status</th>
                <th className="py-3.5 px-4 font-medium">Owner UID</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E0D6]">
              {projects.map((p) => (
                <tr key={p.id}>
                  <td className="py-4 px-6 font-serif text-lg text-[#292826]">{p.title}</td>
                  <td className="py-4 px-4 text-[#66615A]">{p.category}</td>
                  <td className="py-4 px-4 font-mono tabular-nums text-xs">
                    {formatPhysicalDimensions(p.dimensions)}
                  </td>
                  <td className="py-4 px-4 font-mono tabular-nums text-xs">{p.pageCount}</td>
                  <td className="py-4 px-4 capitalize text-xs text-[#66615A]">{p.status}</td>
                  <td className="py-4 px-4 font-mono text-xs text-[#66615A]">{p.ownerId}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

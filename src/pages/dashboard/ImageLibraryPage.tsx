import { useAuth } from '../../context/AuthContext';
import { LibraryWorkspace } from '../../components/library/LibraryWorkspace';

export function ImageLibraryPage() {
  const { user } = useAuth();

  return (
    <div>
      <div className="pb-6 mb-6 border-b border-[#E8E0D6]">
        <p className="text-xs uppercase tracking-[0.18em] text-[#66615A] mb-1.5">
          Asset Repository
        </p>
        <h1 className="font-serif text-4xl font-normal text-[#292826]">Image Library</h1>
        <p className="text-sm text-[#66615A] mt-1.5 max-w-2xl">
          Organize hundreds of studio photographs with folders, collections, tags, duplicate
          detection, and non-destructive archival storage for high-resolution PDF publishing.
        </p>
      </div>

      <LibraryWorkspace mode="firebase" uid={user?.uid ?? null} />
    </div>
  );
}

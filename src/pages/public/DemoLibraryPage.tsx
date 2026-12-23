import { Link } from 'react-router-dom';
import { ArrowLeft, BookOpen } from 'lucide-react';
import { LibraryWorkspace } from '../../components/library/LibraryWorkspace';

export function DemoLibraryPage() {
  return (
    <div className="min-h-screen bg-[#F7F4EF] text-[#292826] flex flex-col">
      <header className="h-14 px-6 bg-white border-b border-[#E8E0D6] flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Link
            to="/"
            className="font-serif text-xl tracking-[0.16em] text-[#292826] uppercase"
          >
            LEQIR ALBUM
          </Link>
          <span className="h-4 w-px bg-[#E8E0D6]" />
          <span className="text-xs uppercase tracking-[0.16em] text-[#66615A]">
            Asset Library — Interactive Studio Preview
          </span>
        </div>

        <div className="flex items-center gap-3">
          <Link
            to="/editor/demo"
            className="px-3.5 py-1.5 border border-[#E8E0D6] bg-white text-xs text-[#292826] hover:bg-[#F7F4EF] flex items-center gap-1.5"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Open Album Editor</span>
          </Link>
          <Link
            to="/auth"
            className="px-3.5 py-1.5 bg-[#292826] text-white text-xs uppercase tracking-[0.12em] hover:bg-[#3f3d3a]"
          >
            Sign In to Save to Cloud
          </Link>
        </div>
      </header>

      <main className="flex-1 p-6 max-w-[1600px] w-full mx-auto">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <Link
              to="/editor/demo"
              className="inline-flex items-center gap-1 text-xs text-[#66615A] hover:text-[#292826] mb-2"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Studio Editor</span>
            </Link>
            <h1 className="font-serif text-3xl font-normal text-[#292826]">
              Studio Image Library
            </h1>
            <p className="text-xs text-[#66615A] mt-1">
              Connected live to your local Studio Preview album pages. Sign in to sync originals
              and metadata to Firebase Cloud Storage &amp; Firestore.
            </p>
          </div>
        </div>

        <LibraryWorkspace mode="demo" />
      </main>
    </div>
  );
}

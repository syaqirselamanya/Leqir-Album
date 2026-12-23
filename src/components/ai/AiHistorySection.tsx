import { useMemo, useState } from 'react';
import { Clock, History, Trash2 } from 'lucide-react';
import type { AiHistoryStatus } from '../../types/aiAssistant';
import { useAiAssistantStore } from '../../store/aiAssistantStore';

const STATUS_BADGE_STYLES: Record<AiHistoryStatus, string> = {
  generated: 'bg-[#FAF7F2] text-[#8B7355] border-[#E8E0D6]',
  accepted: 'bg-[#F2F8F4] text-[#2E6B47] border-[#2E6B47]/30',
  applied: 'bg-[#292826] text-white border-[#292826]',
  rejected: 'bg-[#FDF4F3] text-[#8F352E] border-[#8F352E]/30',
  error: 'bg-[#FDF4F3] text-[#8F352E] border-[#8F352E]/40',
};

export function AiHistorySection() {
  const { aiHistory, clearHistory } = useAiAssistantStore();
  const [filter, setFilter] = useState<'all' | 'generated' | 'applied' | 'decisions'>('all');
  const [confirmClear, setConfirmClear] = useState(false);

  const filteredEntries = useMemo(() => {
    if (filter === 'all') return aiHistory;
    if (filter === 'generated') return aiHistory.filter((e) => e.status === 'generated');
    if (filter === 'applied') return aiHistory.filter((e) => e.status === 'applied');
    return aiHistory.filter((e) => e.status === 'accepted' || e.status === 'rejected');
  }, [aiHistory, filter]);

  return (
    <div data-testid="ai-history-section" className="space-y-3.5">
      <div className="bg-white border border-[#E8E0D6] p-3.5 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-xs font-medium text-[#292826]">AI Activity History</h3>
            <p className="text-[11px] text-[#66615A] mt-0.5 leading-relaxed">
              Dedicated log of AI suggestions, layout proposals, captions, and review decisions.
              Tracked separately from Editor Undo/Redo (<span className="font-mono">Ctrl+Z</span>).
            </p>
          </div>
          {aiHistory.length > 0 && !confirmClear && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="p-1.5 text-[#66615A] hover:text-[#8F352E] cursor-pointer shrink-0"
              title="Clear AI history log"
              aria-label="Clear AI history log"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {confirmClear && (
          <div className="bg-[#FDF4F3] border border-[#8F352E]/40 p-2.5 flex items-center justify-between gap-2 text-[11px]">
            <span className="text-[#8F352E]">
              Clear AI activity log? (Your album pages are untouched.)
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-2 py-1 border border-[#E8E0D6] bg-white text-[#292826] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  clearHistory();
                  setConfirmClear(false);
                }}
                className="px-2 py-1 bg-[#8F352E] text-white cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>
        )}

        {/* Filter Bar */}
        <div className="grid grid-cols-4 border border-[#E8E0D6] bg-[#FAF7F2] p-0.5 text-[10px]">
          {(
            [
              { id: 'all', label: `All (${aiHistory.length})` },
              { id: 'generated', label: 'Generated' },
              { id: 'applied', label: 'Applied' },
              { id: 'decisions', label: 'Reviews' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`py-1 font-medium cursor-pointer ${
                filter === tab.id
                  ? 'bg-[#292826] text-white'
                  : 'text-[#66615A] hover:text-[#292826]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {filteredEntries.length === 0 ? (
        <div className="bg-white border border-[#E8E0D6] p-6 text-center space-y-1.5">
          <History className="w-5 h-5 text-[#8B7355] mx-auto" />
          <p className="text-xs font-medium text-[#292826]">No AI Activity Logged Yet</p>
          <p className="text-[11px] text-[#66615A]">
            Photo reviews, auto-arrange proposals, layout recommendations, and captions will appear
            here as you work.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {filteredEntries.map((entry) => (
            <div
              key={entry.id}
              data-testid="ai-history-entry"
              className="bg-white border border-[#E8E0D6] p-3 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-block px-1.5 py-0.5 border text-[9px] uppercase tracking-wider font-medium ${
                    STATUS_BADGE_STYLES[entry.status]
                  }`}
                >
                  {entry.status}
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#66615A]">
                  <Clock className="w-3 h-3" />
                  {new Date(entry.timestamp).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </span>
              </div>
              <p className="text-xs font-medium text-[#292826]">{entry.title}</p>
              <p className="text-[11px] text-[#66615A] leading-snug">{entry.summary}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

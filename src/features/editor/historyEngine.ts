import type { AlbumPage } from '../../types/album';
import { clonePagesSnapshot } from './objectFactory';

export interface EditorHistorySnapshot {
  pages: AlbumPage[];
  activePageId: string | null;
  label: string;
}

export interface HistoryState {
  past: EditorHistorySnapshot[];
  future: EditorHistorySnapshot[];
  maxEntries: number;
}

export function createInitialHistory(maxEntries: number = 50): HistoryState {
  return {
    past: [],
    future: [],
    maxEntries,
  };
}

export function pushHistorySnapshot(
  history: HistoryState,
  currentPages: AlbumPage[],
  activePageId: string | null,
  label: string
): HistoryState {
  const entry: EditorHistorySnapshot = {
    pages: clonePagesSnapshot(currentPages),
    activePageId,
    label,
  };
  const nextPast = [...history.past, entry];
  if (nextPast.length > history.maxEntries) {
    nextPast.shift();
  }
  return {
    ...history,
    past: nextPast,
    future: [],
  };
}

export function applyUndo(
  history: HistoryState,
  currentPages: AlbumPage[],
  currentActivePageId: string | null
): {
  history: HistoryState;
  restored: EditorHistorySnapshot | null;
} {
  if (history.past.length === 0) {
    return { history, restored: null };
  }
  const previous = history.past[history.past.length - 1];
  const nextPast = history.past.slice(0, -1);
  const currentEntry: EditorHistorySnapshot = {
    pages: clonePagesSnapshot(currentPages),
    activePageId: currentActivePageId,
    label: previous.label,
  };

  return {
    history: {
      ...history,
      past: nextPast,
      future: [currentEntry, ...history.future].slice(0, history.maxEntries),
    },
    restored: {
      pages: clonePagesSnapshot(previous.pages),
      activePageId: previous.activePageId,
      label: previous.label,
    },
  };
}

export function applyRedo(
  history: HistoryState,
  currentPages: AlbumPage[],
  currentActivePageId: string | null
): {
  history: HistoryState;
  restored: EditorHistorySnapshot | null;
} {
  if (history.future.length === 0) {
    return { history, restored: null };
  }
  const nextSnapshot = history.future[0];
  const nextFuture = history.future.slice(1);
  const currentEntry: EditorHistorySnapshot = {
    pages: clonePagesSnapshot(currentPages),
    activePageId: currentActivePageId,
    label: nextSnapshot.label,
  };

  return {
    history: {
      ...history,
      past: [...history.past, currentEntry].slice(-history.maxEntries),
      future: nextFuture,
    },
    restored: {
      pages: clonePagesSnapshot(nextSnapshot.pages),
      activePageId: nextSnapshot.activePageId,
      label: nextSnapshot.label,
    },
  };
}

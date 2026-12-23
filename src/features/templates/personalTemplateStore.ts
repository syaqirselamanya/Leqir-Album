import type { CustomTemplateRecord } from '../../types/album';

const FAVOURITES_KEY = 'leqir_favourite_templates_v1';
const DEMO_PERSONAL_TEMPLATES_KEY = 'leqir_demo_personal_templates_v1';

export function loadFavouriteTemplateIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(FAVOURITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function toggleFavouriteTemplateId(templateId: string): string[] {
  const current = loadFavouriteTemplateIds();
  const exists = current.includes(templateId);
  const next = exists ? current.filter((id) => id !== templateId) : [...current, templateId];
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(FAVOURITES_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}

export function loadDemoPersonalTemplates(): CustomTemplateRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(DEMO_PERSONAL_TEMPLATES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CustomTemplateRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveDemoPersonalTemplate(record: CustomTemplateRecord): CustomTemplateRecord[] {
  const current = loadDemoPersonalTemplates();
  const next = [record, ...current.filter((item) => item.id !== record.id)].slice(0, 30);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DEMO_PERSONAL_TEMPLATES_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}

export function renameDemoPersonalTemplate(id: string, name: string): CustomTemplateRecord[] {
  const current = loadDemoPersonalTemplates();
  const next = current.map((item) => (item.id === id ? { ...item, name } : item));
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DEMO_PERSONAL_TEMPLATES_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  return next;
}

export function deleteDemoPersonalTemplate(id: string): CustomTemplateRecord[] {
  const current = loadDemoPersonalTemplates();
  const next = current.filter((item) => item.id !== id);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DEMO_PERSONAL_TEMPLATES_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  return next;
}

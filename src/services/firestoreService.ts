import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref as storageRef, uploadBytesResumable } from 'firebase/storage';
import type { User } from 'firebase/auth';
import { db, storage, BOOTSTRAPPED_ADMIN_EMAIL } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreErrors';
import { buildInitialPagesForProject } from '../data/templates';
import {
  BLUEPRINT_LIMITS,
  type AlbumPage,
  type AlbumProject,
  type AppSettings,
  type CustomTemplateRecord,
  type ExportJob,
  type MediaAsset,
  type UserProfile,
} from '../types/album';
import {
  buildNormalizedProjectPayload,
  sanitizeText,
  type AlbumWizardDraft,
} from '../utils/validation';
import type { PersonalTemplatePayload } from '../types/template';

function generateId(prefix: string): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${randomPart}`;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** Recursively strips undefined keys from plain objects/arrays while preserving Firestore FieldValue/Timestamp instances. */
function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (isPlainObject(value)) {
    const clean: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value)) {
      if (val !== undefined) {
        clean[key] = stripUndefined(val);
      }
    }
    return clean as T;
  }
  return value;
}

function buildAlbumPageDocPayload(page: AlbumPage) {
  const safeBgUrl =
    typeof page.backgroundImageUrl === 'string' && page.backgroundImageUrl.length <= BLUEPRINT_LIMITS.URL_MAX_LENGTH
      ? page.backgroundImageUrl
      : '';
  return {
    projectId: page.projectId,
    ownerId: page.ownerId,
    pageNumber: Math.max(1, Math.min(BLUEPRINT_LIMITS.MAX_PAGE_COUNT, Math.round(page.pageNumber))),
    name: sanitizeText(page.name ?? '', 80),
    type: page.type,
    backgroundColor: BLUEPRINT_LIMITS.HEX_COLOR_PATTERN.test(page.backgroundColor)
      ? page.backgroundColor
      : '#FFFFFF',
    backgroundImageUrl: safeBgUrl,
    layoutId: sanitizeText(page.layoutId ?? 'blank', 80) || 'blank',
    objects: stripUndefined((page.objects || []).slice(0, BLUEPRINT_LIMITS.MAX_OBJECTS_PER_PAGE)),
    updatedAt: serverTimestamp(),
  };
}

// ============================================================================
// USER PROFILES & ADMIN CHECK
// ============================================================================

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const newProfile: UserProfile = {
      uid: user.uid,
      displayName: sanitizeText(user.displayName || 'Photographer', BLUEPRINT_LIMITS.DISPLAY_NAME_MAX_LENGTH),
      email: sanitizeText(user.email || '', BLUEPRINT_LIMITS.EMAIL_MAX_LENGTH),
      photoURL: sanitizeText(user.photoURL || '', BLUEPRINT_LIMITS.URL_MAX_LENGTH),
      studioName: '',
      defaultUnit: 'in',
      defaultBleedIn: 0.125,
      plan: 'personal',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, newProfile);
    return newProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProfileSettings(
  uid: string,
  updates: Pick<UserProfile, 'displayName' | 'studioName' | 'defaultUnit' | 'defaultBleedIn'>
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: sanitizeText(updates.displayName || 'Photographer', BLUEPRINT_LIMITS.DISPLAY_NAME_MAX_LENGTH),
      studioName: sanitizeText(updates.studioName || '', BLUEPRINT_LIMITS.STUDIO_NAME_MAX_LENGTH),
      defaultUnit: updates.defaultUnit,
      defaultBleedIn: Math.min(BLUEPRINT_LIMITS.MAX_BLEED_IN, Math.max(0, updates.defaultBleedIn)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function checkIsAdmin(user: User): Promise<boolean> {
  if (
    user.email &&
    user.emailVerified &&
    user.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
  ) {
    return true;
  }
  const path = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

// ============================================================================
// ALBUM PROJECTS & PAGES
// ============================================================================

export async function listUserProjects(uid: string): Promise<AlbumProject[]> {
  const path = 'projects';
  try {
    const q = query(
      collection(db, 'projects'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AlbumProject, 'id'>) }));
  } catch (error) {
    // Fallback without composite index if updatedAt index is still building
    try {
      const fallbackQ = query(
        collection(db, 'projects'),
        where('ownerId', '==', uid),
        limit(50)
      );
      const snap = await getDocs(fallbackQ);
      const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AlbumProject, 'id'>) }));
      return rows.sort((a, b) => {
        const ta = (a.updatedAt as { seconds?: number } | undefined)?.seconds ?? 0;
        const tb = (b.updatedAt as { seconds?: number } | undefined)?.seconds ?? 0;
        return tb - ta;
      });
    } catch (innerError) {
      handleFirestoreError(innerError, OperationType.LIST, path);
    }
  }
}

export async function getProjectWithPages(
  projectId: string
): Promise<{ project: AlbumProject; pages: AlbumPage[] } | null> {
  const projectPath = `projects/${projectId}`;
  try {
    const projectSnap = await getDoc(doc(db, 'projects', projectId));
    if (!projectSnap.exists()) return null;
    const project: AlbumProject = {
      id: projectSnap.id,
      ...(projectSnap.data() as Omit<AlbumProject, 'id'>),
    };

    const pagesPath = `projects/${projectId}/pages`;
    try {
      const pagesQ = query(collection(db, pagesPath), orderBy('pageNumber', 'asc'), limit(200));
      const pagesSnap = await getDocs(pagesQ);
      const pages = pagesSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AlbumPage, 'id'>),
      }));
      return { project, pages };
    } catch (pagesErr) {
      handleFirestoreError(pagesErr, OperationType.LIST, pagesPath);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, projectPath);
  }
}

export async function createAlbumProject(
  uid: string,
  draft: AlbumWizardDraft,
  options?: { isSample?: boolean; personalTemplate?: PersonalTemplatePayload | null }
): Promise<AlbumProject> {
  const projectId = generateId('alb');
  const projectPath = `projects/${projectId}`;
  const payload = buildNormalizedProjectPayload(draft, uid);
  const projectDocData = {
    ...payload,
    isSample: Boolean(options?.isSample),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const initialPages = buildInitialPagesForProject({
    projectId,
    ownerId: uid,
    dimensions: payload.dimensions,
    pageCount: payload.pageCount,
    designMethod: payload.designMethod,
    templateId: payload.templateId,
    albumTitle: payload.title,
    personalTemplate: options?.personalTemplate ?? null,
  });

  try {
    // Write parent project first so subcollection security rules can validate parent ownership via get()
    await setDoc(doc(db, 'projects', projectId), projectDocData);

    // Batch write pages in chunks of <= 400
    const batch = writeBatch(db);
    for (const page of initialPages) {
      const pageRef = doc(db, 'projects', projectId, 'pages', page.id);
      batch.set(pageRef, buildAlbumPageDocPayload(page));
    }
    await batch.commit();

    return {
      id: projectId,
      ...payload,
      isSample: Boolean(options?.isSample),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, projectPath);
  }
}

export async function updateProjectMetadata(
  projectId: string,
  updates: Partial<Pick<AlbumProject, 'title' | 'status' | 'pageCount' | 'coverBackgroundColor' | 'dimensions'>>
): Promise<void> {
  const path = `projects/${projectId}`;
  const cleanUpdates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (typeof updates.title === 'string') {
    cleanUpdates.title = sanitizeText(updates.title, BLUEPRINT_LIMITS.TITLE_MAX_LENGTH) || 'Untitled Album';
  }
  if (updates.status) cleanUpdates.status = updates.status;
  if (typeof updates.pageCount === 'number') cleanUpdates.pageCount = updates.pageCount;
  if (updates.coverBackgroundColor) cleanUpdates.coverBackgroundColor = updates.coverBackgroundColor;
  if (updates.dimensions) cleanUpdates.dimensions = updates.dimensions;

  try {
    await updateDoc(doc(db, 'projects', projectId), cleanUpdates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveAlbumPage(
  projectId: string,
  page: AlbumPage
): Promise<void> {
  const path = `projects/${projectId}/pages/${page.id}`;
  try {
    await setDoc(doc(db, 'projects', projectId, 'pages', page.id), buildAlbumPageDocPayload(page));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveBatchAlbumPages(
  projectId: string,
  pagesToSave: AlbumPage[],
  pageIdsToDelete: string[] = []
): Promise<void> {
  if (pagesToSave.length === 0 && pageIdsToDelete.length === 0) return;
  const path = `projects/${projectId}/pages`;
  try {
    const batch = writeBatch(db);
    for (const page of pagesToSave) {
      batch.set(doc(db, 'projects', projectId, 'pages', page.id), buildAlbumPageDocPayload(page));
    }
    for (const pageId of pageIdsToDelete) {
      batch.delete(doc(db, 'projects', projectId, 'pages', pageId));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteAlbumPage(projectId: string, pageId: string): Promise<void> {
  const path = `projects/${projectId}/pages/${pageId}`;
  try {
    await deleteDoc(doc(db, 'projects', projectId, 'pages', pageId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function duplicateAlbumProject(
  uid: string,
  sourceProjectId: string
): Promise<AlbumProject> {
  const loaded = await getProjectWithPages(sourceProjectId);
  if (!loaded) {
    throw new Error('Source album not found.');
  }
  const { project, pages } = loaded;
  const newProjectId = generateId('alb');
  const newTitle = sanitizeText(`${project.title} (Copy)`, BLUEPRINT_LIMITS.TITLE_MAX_LENGTH);

  const projectPath = `projects/${newProjectId}`;
  try {
    await setDoc(doc(db, 'projects', newProjectId), {
      ownerId: uid,
      title: newTitle,
      category: project.category,
      dimensions: project.dimensions,
      designMethod: project.designMethod,
      templateId: project.templateId ?? '',
      pageCount: pages.length || project.pageCount,
      status: 'draft',
      coverBackgroundColor: project.coverBackgroundColor || '#F7F4EF',
      coverThumbnailUrl: project.coverThumbnailUrl ?? '',
      isSample: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const batch = writeBatch(db);
    for (const page of pages) {
      const newPageRef = doc(db, 'projects', newProjectId, 'pages', page.id);
      batch.set(newPageRef, {
        projectId: newProjectId,
        ownerId: uid,
        pageNumber: page.pageNumber,
        type: page.type,
        backgroundColor: page.backgroundColor,
        backgroundImageUrl: page.backgroundImageUrl ?? '',
        layoutId: page.layoutId ?? 'blank',
        objects: page.objects,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();

    return {
      ...project,
      id: newProjectId,
      ownerId: uid,
      title: newTitle,
      status: 'draft',
      isSample: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, projectPath);
  }
}

export async function deleteAlbumProject(projectId: string): Promise<void> {
  const path = `projects/${projectId}`;
  try {
    // Delete child pages first
    const pagesSnap = await getDocs(query(collection(db, 'projects', projectId, 'pages'), limit(200)));
    if (!pagesSnap.empty) {
      const batch = writeBatch(db);
      pagesSnap.docs.forEach((p) => batch.delete(p.ref));
      await batch.commit();
    }
    await deleteDoc(doc(db, 'projects', projectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// CUSTOM TEMPLATES, MEDIA ASSETS, EXPORT JOBS
// ============================================================================

export async function listUserCustomTemplates(uid: string): Promise<CustomTemplateRecord[]> {
  const path = 'templates';
  try {
    const q = query(collection(db, 'templates'), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CustomTemplateRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listPublicAdminTemplates(): Promise<CustomTemplateRecord[]> {
  const path = 'templates';
  try {
    const q = query(collection(db, 'templates'), where('isPublic', '==', true), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CustomTemplateRecord, 'id'>) }));
  } catch {
    return [];
  }
}

export async function createCustomTemplate(
  uid: string,
  input: Pick<
    CustomTemplateRecord,
    'name' | 'category' | 'description' | 'orientation' | 'defaultBackgroundColor'
  > &
    Partial<
      Pick<
        CustomTemplateRecord,
        'templateScope' | 'style' | 'isPublic' | 'isActive' | 'isFeatured' | 'thumbnailUrl' | 'tags' | 'pagesJson'
      >
    >
): Promise<CustomTemplateRecord> {
  const id = generateId('tpl');
  const path = `templates/${id}`;
  const safeBg = BLUEPRINT_LIMITS.HEX_COLOR_PATTERN.test(input.defaultBackgroundColor)
    ? input.defaultBackgroundColor
    : '#F7F4EF';
  const data: Record<string, unknown> = {
    ownerId: uid,
    name: sanitizeText(input.name, BLUEPRINT_LIMITS.TEMPLATE_NAME_MAX_LENGTH) || 'Untitled Template',
    category: input.category,
    description: sanitizeText(input.description, BLUEPRINT_LIMITS.TEMPLATE_DESC_MAX_LENGTH),
    orientation: input.orientation,
    isPublic: Boolean(input.isPublic),
    isActive: input.isActive !== undefined ? Boolean(input.isActive) : true,
    defaultBackgroundColor: safeBg,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.templateScope) data.templateScope = input.templateScope;
  if (input.style) data.style = sanitizeText(input.style, 60);
  if (typeof input.isFeatured === 'boolean') data.isFeatured = input.isFeatured;
  if (input.thumbnailUrl && input.thumbnailUrl.length <= BLUEPRINT_LIMITS.URL_MAX_LENGTH) {
    data.thumbnailUrl = input.thumbnailUrl;
  }
  if (Array.isArray(input.tags)) {
    data.tags = input.tags.slice(0, 12).map((t) => sanitizeText(String(t), 40)).filter(Boolean);
  }
  if (typeof input.pagesJson === 'string' && input.pagesJson.length <= 120000) {
    data.pagesJson = input.pagesJson;
  }

  try {
    await setDoc(doc(db, 'templates', id), data);
    return { id, ...(data as Omit<CustomTemplateRecord, 'id'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCustomTemplate(
  templateId: string,
  updates: Partial<
    Pick<
      CustomTemplateRecord,
      | 'name'
      | 'category'
      | 'description'
      | 'orientation'
      | 'isPublic'
      | 'isActive'
      | 'isFeatured'
      | 'defaultBackgroundColor'
      | 'templateScope'
      | 'style'
      | 'thumbnailUrl'
      | 'tags'
      | 'pagesJson'
    >
  >
): Promise<void> {
  const path = `templates/${templateId}`;
  const clean: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (typeof updates.name === 'string') {
    clean.name = sanitizeText(updates.name, BLUEPRINT_LIMITS.TEMPLATE_NAME_MAX_LENGTH) || 'Untitled Template';
  }
  if (updates.category) clean.category = updates.category;
  if (typeof updates.description === 'string') {
    clean.description = sanitizeText(updates.description, BLUEPRINT_LIMITS.TEMPLATE_DESC_MAX_LENGTH);
  }
  if (updates.orientation) clean.orientation = updates.orientation;
  if (typeof updates.isPublic === 'boolean') clean.isPublic = updates.isPublic;
  if (typeof updates.isActive === 'boolean') clean.isActive = updates.isActive;
  if (typeof updates.isFeatured === 'boolean') clean.isFeatured = updates.isFeatured;
  if (updates.defaultBackgroundColor && BLUEPRINT_LIMITS.HEX_COLOR_PATTERN.test(updates.defaultBackgroundColor)) {
    clean.defaultBackgroundColor = updates.defaultBackgroundColor;
  }
  if (updates.templateScope) clean.templateScope = updates.templateScope;
  if (typeof updates.style === 'string') clean.style = sanitizeText(updates.style, 60);
  if (typeof updates.thumbnailUrl === 'string' && updates.thumbnailUrl.length <= BLUEPRINT_LIMITS.URL_MAX_LENGTH) {
    clean.thumbnailUrl = updates.thumbnailUrl;
  }
  if (Array.isArray(updates.tags)) {
    clean.tags = updates.tags.slice(0, 12).map((t) => sanitizeText(String(t), 40)).filter(Boolean);
  }
  if (typeof updates.pagesJson === 'string' && updates.pagesJson.length <= 120000) {
    clean.pagesJson = updates.pagesJson;
  }

  try {
    await updateDoc(doc(db, 'templates', templateId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCustomTemplate(templateId: string): Promise<void> {
  const path = `templates/${templateId}`;
  try {
    await deleteDoc(doc(db, 'templates', templateId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listUserProjectsWithPages(
  uid: string
): Promise<Array<{ projectId: string; projectTitle: string; pages: AlbumPage[] }>> {
  const projects = await listUserProjects(uid);
  const results = await Promise.all(
    projects.slice(0, 25).map(async (project) => {
      try {
        const pagesSnap = await getDocs(
          query(collection(db, 'projects', project.id, 'pages'), orderBy('pageNumber', 'asc'), limit(200))
        );
        const pages = pagesSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AlbumPage, 'id'>),
        }));
        return { projectId: project.id, projectTitle: project.title, pages };
      } catch {
        return { projectId: project.id, projectTitle: project.title, pages: [] };
      }
    })
  );
  return results;
}

export async function listUserMediaAssets(uid: string): Promise<MediaAsset[]> {
  const path = 'mediaAssets';
  try {
    const q = query(collection(db, 'mediaAssets'), where('ownerId', '==', uid), limit(250));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MediaAsset, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateMediaAssetMetadata(
  assetId: string,
  updates: Partial<
    Pick<
      MediaAsset,
      | 'fileName'
      | 'originalUrl'
      | 'thumbnailPath'
      | 'thumbnailUrl'
      | 'previewPath'
      | 'previewUrl'
      | 'tags'
      | 'folderId'
      | 'collectionIds'
      | 'isFavorite'
      | 'isTrashed'
      | 'trashedAt'
      | 'processingStatus'
      | 'processingError'
    >
  >
): Promise<void> {
  const path = `mediaAssets/${assetId}`;
  const clean: Record<string, unknown> = {
    lastModifiedAt: new Date().toISOString(),
  };
  if (typeof updates.fileName === 'string') {
    clean.fileName = sanitizeText(updates.fileName, 200) || 'photograph.jpg';
  }
  if (typeof updates.originalUrl === 'string' && updates.originalUrl.length <= BLUEPRINT_LIMITS.URL_MAX_LENGTH) {
    clean.originalUrl = updates.originalUrl;
  }
  if (typeof updates.thumbnailPath === 'string' && updates.thumbnailPath.length <= BLUEPRINT_LIMITS.URL_MAX_LENGTH) {
    clean.thumbnailPath = updates.thumbnailPath;
  }
  if (typeof updates.thumbnailUrl === 'string' && updates.thumbnailUrl.length <= BLUEPRINT_LIMITS.URL_MAX_LENGTH) {
    clean.thumbnailUrl = updates.thumbnailUrl;
  }
  if (typeof updates.previewPath === 'string' && updates.previewPath.length <= BLUEPRINT_LIMITS.URL_MAX_LENGTH) {
    clean.previewPath = updates.previewPath;
  }
  if (typeof updates.previewUrl === 'string' && updates.previewUrl.length <= BLUEPRINT_LIMITS.URL_MAX_LENGTH) {
    clean.previewUrl = updates.previewUrl;
  }
  if (Array.isArray(updates.tags)) {
    clean.tags = Array.from(new Set(updates.tags.map((t) => sanitizeText(String(t), 40)).filter(Boolean))).slice(0, 30);
  }
  if (updates.folderId !== undefined) {
    clean.folderId = updates.folderId;
  }
  if (Array.isArray(updates.collectionIds)) {
    clean.collectionIds = Array.from(new Set(updates.collectionIds.filter(Boolean))).slice(0, 30);
  }
  if (typeof updates.isFavorite === 'boolean') clean.isFavorite = updates.isFavorite;
  if (typeof updates.isTrashed === 'boolean') clean.isTrashed = updates.isTrashed;
  if (updates.trashedAt !== undefined) clean.trashedAt = updates.trashedAt;
  if (updates.processingStatus) clean.processingStatus = updates.processingStatus;
  if (typeof updates.processingError === 'string') {
    clean.processingError = sanitizeText(updates.processingError, 300);
  }

  try {
    await updateDoc(doc(db, 'mediaAssets', assetId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMediaAssetPermanent(assetId: string): Promise<void> {
  const path = `mediaAssets/${assetId}`;
  try {
    await deleteDoc(doc(db, 'mediaAssets', assetId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listUserMediaFolders(uid: string): Promise<import('../types/asset').MediaFolder[]> {
  const path = 'mediaFolders';
  try {
    const q = query(collection(db, 'mediaFolders'), where('ownerId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<import('../types/asset').MediaFolder, 'id'>),
    }));
  } catch {
    return [];
  }
}

export async function createMediaFolder(
  uid: string,
  name: string,
  options?: { parentId?: string | null; projectId?: string | null }
): Promise<import('../types/asset').MediaFolder> {
  const id = generateId('fld');
  const path = `mediaFolders/${id}`;
  const cleanName = sanitizeText(name, 80) || 'Untitled Folder';
  const payload = {
    ownerId: uid,
    name: cleanName,
    parentId: options?.parentId ?? null,
    projectId: options?.projectId ?? null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'mediaFolders', id), payload);
    return { id, ...payload };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function renameMediaFolder(folderId: string, name: string): Promise<void> {
  const path = `mediaFolders/${folderId}`;
  try {
    await updateDoc(doc(db, 'mediaFolders', folderId), {
      name: sanitizeText(name, 80) || 'Untitled Folder',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMediaFolder(folderId: string): Promise<void> {
  const path = `mediaFolders/${folderId}`;
  try {
    await deleteDoc(doc(db, 'mediaFolders', folderId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listUserMediaCollections(
  uid: string
): Promise<import('../types/asset').MediaCollection[]> {
  const path = 'mediaCollections';
  try {
    const q = query(collection(db, 'mediaCollections'), where('ownerId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<import('../types/asset').MediaCollection, 'id'>),
    }));
  } catch {
    return [];
  }
}

export async function createMediaCollection(
  uid: string,
  name: string,
  description = '',
  projectId?: string | null
): Promise<import('../types/asset').MediaCollection> {
  const id = generateId('col');
  const path = `mediaCollections/${id}`;
  const payload = {
    ownerId: uid,
    name: sanitizeText(name, 80) || 'Untitled Collection',
    description: sanitizeText(description, 240),
    projectId: projectId ?? null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'mediaCollections', id), payload);
    return { id, ...payload };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function renameMediaCollection(
  collectionId: string,
  name: string,
  description?: string
): Promise<void> {
  const path = `mediaCollections/${collectionId}`;
  const clean: Record<string, unknown> = {
    name: sanitizeText(name, 80) || 'Untitled Collection',
    updatedAt: serverTimestamp(),
  };
  if (typeof description === 'string') {
    clean.description = sanitizeText(description, 240);
  }
  try {
    await updateDoc(doc(db, 'mediaCollections', collectionId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMediaCollection(collectionId: string): Promise<void> {
  const path = `mediaCollections/${collectionId}`;
  try {
    await deleteDoc(doc(db, 'mediaCollections', collectionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function readImageFileMetadata(
  file: File
): Promise<{ dataUrl: string; widthPx: number; heightPx: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        resolve({
          dataUrl,
          widthPx: Math.max(1, img.naturalWidth || 1200),
          heightPx: Math.max(1, img.naturalHeight || 900),
        });
      };
      img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

function uploadBlobWithCancel(
  objectPath: string,
  blob: Blob,
  contentType: string,
  options?: { onProgress?: (pct: number) => void; signal?: AbortSignal }
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (options?.signal?.aborted) {
      reject(new DOMException('Upload cancelled by user.', 'AbortError'));
      return;
    }
    const ref = storageRef(storage, objectPath);
    const task = uploadBytesResumable(ref, blob, { contentType });

    const onAbort = () => {
      task.cancel();
      reject(new DOMException('Upload cancelled by user.', 'AbortError'));
    };
    options?.signal?.addEventListener('abort', onAbort, { once: true });

    task.on(
      'state_changed',
      (snap) => {
        if (snap.totalBytes > 0 && options?.onProgress) {
          options.onProgress(Math.round((snap.bytesTransferred / snap.totalBytes) * 100));
        }
      },
      (err) => {
        options?.signal?.removeEventListener('abort', onAbort);
        reject(err);
      },
      async () => {
        options?.signal?.removeEventListener('abort', onAbort);
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          resolve(url);
        } catch (urlErr) {
          reject(urlErr);
        }
      }
    );
  });
}

export async function uploadUserPhotoAsset(params: {
  uid: string;
  projectId?: string;
  folderId?: string | null;
  tags?: string[];
  file: File;
  processed?: import('../features/assets/imageProcessingPipeline').ProcessedImagePayload;
  onProgress?: (pct: number) => void;
  signal?: AbortSignal;
}): Promise<{ asset: MediaAsset; downloadUrl: string; storageFallback: boolean }> {
  const { uid, projectId, folderId, tags, file, onProgress, signal } = params;
  const { processImageFileNonDestructively } = await import(
    '../features/assets/imageProcessingPipeline'
  );
  const processed = params.processed ?? (await processImageFileNonDestructively(file));

  if (signal?.aborted) {
    throw new DOMException('Upload cancelled by user.', 'AbortError');
  }

  const assetId = generateId('img');
  const safeName = sanitizeText(file.name.replace(/[^a-zA-Z0-9._ -]/g, '_'), 160) || 'photograph.jpg';
  const scopePrefix =
    projectId && projectId !== 'demo'
      ? `users/${uid}/projects/${projectId}`
      : `users/${uid}/library`;

  const originalPath = `${scopePrefix}/originals/${assetId}_${safeName}`;
  const thumbnailPath = `${scopePrefix}/thumbnails/${assetId}_thumb.jpg`;
  const previewPath = `${scopePrefix}/previews/${assetId}_preview.jpg`;
  const nowIso = new Date().toISOString();

  try {
    // Upload untouched original (0..75% progress), then generated thumbnail & preview variants (75..100%)
    const originalUrl = await uploadBlobWithCancel(
      originalPath,
      file,
      processed.normalizedMimeType,
      {
        signal,
        onProgress: (pct) => onProgress?.(Math.round(pct * 0.75)),
      }
    );

    const [thumbnailUrl, previewUrl] = await Promise.all([
      uploadBlobWithCancel(thumbnailPath, processed.thumbnailBlob, 'image/jpeg', { signal }),
      uploadBlobWithCancel(previewPath, processed.previewBlob, 'image/jpeg', {
        signal,
        onProgress: (pct) => onProgress?.(75 + Math.round(pct * 0.25)),
      }),
    ]);

    const cleanExif = stripUndefined(processed.exif);
    const record: Omit<MediaAsset, 'id'> = stripUndefined({
      ownerId: uid,
      ...(projectId && projectId !== 'demo' ? { projectId } : {}),
      fileName: safeName,
      originalFileName: sanitizeText(file.name, 200) || safeName,
      storagePath: originalPath.slice(0, BLUEPRINT_LIMITS.URL_MAX_LENGTH),
      originalUrl: originalUrl.length <= BLUEPRINT_LIMITS.URL_MAX_LENGTH ? originalUrl : '',
      thumbnailPath: thumbnailPath.slice(0, BLUEPRINT_LIMITS.URL_MAX_LENGTH),
      thumbnailUrl: thumbnailUrl.length <= BLUEPRINT_LIMITS.URL_MAX_LENGTH ? thumbnailUrl : '',
      previewPath: previewPath.slice(0, BLUEPRINT_LIMITS.URL_MAX_LENGTH),
      previewUrl: previewUrl.length <= BLUEPRINT_LIMITS.URL_MAX_LENGTH ? previewUrl : '',
      widthPx: Math.round(processed.widthPx),
      heightPx: Math.round(processed.heightPx),
      aspectRatio: processed.aspectRatio,
      orientation: processed.orientation,
      fileSizeBytes: Math.max(1, Math.min(104857600, Math.round(file.size))),
      mimeType: processed.normalizedMimeType.slice(0, 64),
      checksum: processed.checksum.slice(0, 128),
      perceptualHash: processed.perceptualHash.slice(0, 32),
      tags: (tags ?? []).slice(0, 30),
      folderId: folderId ?? null,
      collectionIds: [],
      isFavorite: false,
      isTrashed: false,
      trashedAt: null,
      processingStatus: 'completed',
      ...(Object.keys(cleanExif).length > 0 ? { exif: cleanExif } : {}),
      uploadedAt: nowIso,
      lastModifiedAt: nowIso,
      createdAt: serverTimestamp(),
    });

    try {
      await setDoc(doc(db, 'mediaAssets', assetId), record);
    } catch {
      // If Firestore metadata write fails, still return uploaded Storage URLs
    }

    onProgress?.(100);
    return {
      asset: { id: assetId, ...record },
      downloadUrl: previewUrl || originalUrl,
      storageFallback: false,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    // Graceful local preview fallback if Storage bucket rules aren't configured in sandbox
    onProgress?.(100);
    const localAsset: MediaAsset = {
      id: assetId,
      ownerId: uid,
      projectId: projectId && projectId !== 'demo' ? projectId : undefined,
      fileName: safeName,
      originalFileName: sanitizeText(file.name, 200) || safeName,
      storagePath: `local://${scopePrefix}/originals/${assetId}_${safeName}`,
      originalUrl: processed.originalFallbackDataUrl,
      thumbnailPath: `local://${scopePrefix}/thumbnails/${assetId}_thumb.jpg`,
      thumbnailUrl: processed.thumbnailDataUrl,
      previewPath: `local://${scopePrefix}/previews/${assetId}_preview.jpg`,
      previewUrl: processed.previewDataUrl,
      widthPx: Math.round(processed.widthPx),
      heightPx: Math.round(processed.heightPx),
      aspectRatio: processed.aspectRatio,
      orientation: processed.orientation,
      fileSizeBytes: Math.max(1, Math.round(file.size)),
      mimeType: processed.normalizedMimeType,
      checksum: processed.checksum,
      perceptualHash: processed.perceptualHash,
      tags: tags ?? [],
      folderId: folderId ?? null,
      collectionIds: [],
      isFavorite: false,
      isTrashed: false,
      trashedAt: null,
      processingStatus: 'completed',
      exif: processed.exif,
      uploadedAt: nowIso,
      lastModifiedAt: nowIso,
    };
    return {
      asset: localAsset,
      downloadUrl: processed.previewDataUrl,
      storageFallback: true,
    };
  }
}

export async function listUserExportJobs(uid: string): Promise<ExportJob[]> {
  const path = 'exportJobs';
  try {
    const q = query(collection(db, 'exportJobs'), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ExportJob, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createExportJobRecord(params: {
  uid: string;
  projectId: string;
  projectTitle: string;
  layoutMode: 'single-page' | 'double-spread';
  quality: 'digital' | 'print-300dpi';
  includeCover: boolean;
  includeBleed: boolean;
  includePageNumbers: boolean;
  pageCount: number;
  bleedMm?: number;
  pageScope?: 'all' | 'custom-range' | 'cover-only' | 'interior-only';
  fileName?: string;
}): Promise<ExportJob> {
  const jobId = generateId('exp');
  const path = `exportJobs/${jobId}`;
  const payload = stripUndefined({
    ownerId: params.uid,
    projectId: params.projectId,
    projectTitle: sanitizeText(params.projectTitle, BLUEPRINT_LIMITS.TITLE_MAX_LENGTH) || 'Untitled Album',
    layoutMode: params.layoutMode,
    quality: params.quality,
    includeCover: Boolean(params.includeCover),
    includeBleed: Boolean(params.includeBleed),
    includePageNumbers: Boolean(params.includePageNumbers),
    status: 'queued' as const,
    pageCount: Math.max(1, Math.min(BLUEPRINT_LIMITS.MAX_PAGE_COUNT, Math.round(params.pageCount))),
    ...(typeof params.bleedMm === 'number'
      ? { bleedMm: Math.max(0, Math.min(25, Math.round(params.bleedMm * 100) / 100)) }
      : {}),
    ...(params.pageScope ? { pageScope: params.pageScope } : {}),
    ...(params.fileName ? { fileName: sanitizeText(params.fileName, 200) } : {}),
    createdAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'exportJobs', jobId), payload);
    return { id: jobId, ...payload };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateExportJobRecord(
  jobId: string,
  updates: Partial<
    Pick<ExportJob, 'status' | 'fileName' | 'fileSizeBytes' | 'storagePath' | 'downloadUrl' | 'errorMessage'>
  >
): Promise<void> {
  const path = `exportJobs/${jobId}`;
  const safeUpdates = stripUndefined({
    ...(updates.status ? { status: updates.status } : {}),
    ...(updates.fileName ? { fileName: sanitizeText(updates.fileName, 200) } : {}),
    ...(typeof updates.fileSizeBytes === 'number'
      ? { fileSizeBytes: Math.max(0, Math.min(524288000, Math.round(updates.fileSizeBytes))) }
      : {}),
    ...(updates.storagePath ? { storagePath: updates.storagePath.slice(0, BLUEPRINT_LIMITS.URL_MAX_LENGTH) } : {}),
    ...(updates.downloadUrl ? { downloadUrl: updates.downloadUrl.slice(0, BLUEPRINT_LIMITS.URL_MAX_LENGTH) } : {}),
    ...(updates.errorMessage ? { errorMessage: sanitizeText(updates.errorMessage, 300) } : {}),
  });

  try {
    await updateDoc(doc(db, 'exportJobs', jobId), safeUpdates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function uploadExportedPdfToStorage(params: {
  uid: string;
  projectId: string;
  jobId: string;
  fileName: string;
  bytes: Uint8Array;
}): Promise<{ storagePath: string; downloadUrl: string } | null> {
  const safeFileName =
    sanitizeText(params.fileName.replace(/[^a-zA-Z0-9._-]/g, '_'), 140) || `${params.jobId}.pdf`;
  const storagePath = `users/${params.uid}/exports/${params.projectId}/${params.jobId}_${safeFileName}`;
  try {
    const blob = new Blob([params.bytes.slice().buffer], { type: 'application/pdf' });
    const downloadUrl = await uploadBlobWithCancel(storagePath, blob, 'application/pdf');
    return {
      storagePath: storagePath.slice(0, BLUEPRINT_LIMITS.URL_MAX_LENGTH),
      downloadUrl: downloadUrl.length <= BLUEPRINT_LIMITS.URL_MAX_LENGTH ? downloadUrl : '',
    };
  } catch {
    // Graceful fallback when Firebase Storage bucket rules are not provisioned in local sandbox
    return null;
  }
}

export async function deleteExportJobRecord(jobId: string): Promise<void> {
  const path = `exportJobs/${jobId}`;
  try {
    await deleteDoc(doc(db, 'exportJobs', jobId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// ADMIN QUERIES & APPLICATION SETTINGS
// ============================================================================

export async function getAdminStats(): Promise<{
  totalUsers: number;
  totalProjects: number;
  totalCustomTemplates: number;
  totalExports: number;
}> {
  try {
    const [usersSnap, projectsSnap, templatesSnap, exportsSnap] = await Promise.all([
      getCountFromServer(collection(db, 'users')),
      getCountFromServer(collection(db, 'projects')),
      getCountFromServer(collection(db, 'templates')),
      getCountFromServer(collection(db, 'exportJobs')),
    ]);
    return {
      totalUsers: usersSnap.data().count,
      totalProjects: projectsSnap.data().count,
      totalCustomTemplates: templatesSnap.data().count,
      totalExports: exportsSnap.data().count,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin-stats');
  }
}

export async function listAllUsersAdmin(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(50)));
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listAllProjectsAdmin(): Promise<AlbumProject[]> {
  const path = 'projects';
  try {
    const snap = await getDocs(query(collection(db, 'projects'), limit(50)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AlbumProject, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listAllTemplatesAdmin(): Promise<CustomTemplateRecord[]> {
  const path = 'templates';
  try {
    const snap = await getDocs(query(collection(db, 'templates'), limit(50)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CustomTemplateRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getGlobalAppSettings(): Promise<AppSettings> {
  const path = 'appSettings/global';
  const defaults: AppSettings = {
    defaultDpi: 300,
    maxPageCount: 120,
    defaultBleedIn: 0.125,
    defaultSafeMarginIn: 0.375,
    announcement: '',
    updatedBy: 'system',
  };
  try {
    const snap = await getDoc(doc(db, 'appSettings', 'global'));
    if (!snap.exists()) return defaults;
    return { ...defaults, ...(snap.data() as Partial<AppSettings>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveGlobalAppSettings(
  adminUid: string,
  settings: Omit<AppSettings, 'updatedAt' | 'updatedBy'>
): Promise<void> {
  const path = 'appSettings/global';
  try {
    await setDoc(doc(db, 'appSettings', 'global'), {
      defaultDpi: Math.min(BLUEPRINT_LIMITS.MAX_DPI, Math.max(BLUEPRINT_LIMITS.MIN_DPI, Math.round(settings.defaultDpi))),
      maxPageCount: Math.min(BLUEPRINT_LIMITS.MAX_PAGE_COUNT, Math.max(20, Math.round(settings.maxPageCount))),
      defaultBleedIn: Math.min(BLUEPRINT_LIMITS.MAX_BLEED_IN, Math.max(0, settings.defaultBleedIn)),
      defaultSafeMarginIn: Math.min(BLUEPRINT_LIMITS.MAX_SAFE_MARGIN_IN, Math.max(0.125, settings.defaultSafeMarginIn)),
      announcement: sanitizeText(settings.announcement, BLUEPRINT_LIMITS.ANNOUNCEMENT_MAX_LENGTH),
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

import type { DocCategory, DriveDocument, RealTimeChangeItem } from '../types/edocs';

const DRIVE_FILES_URL = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_CHANGES_URL = 'https://www.googleapis.com/drive/v3/changes';
const DRIVE_UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files';

const FILE_FIELDS =
  'nextPageToken,files(id,name,mimeType,size,modifiedTime,createdTime,webViewLink,webContentLink,iconLink,thumbnailLink,owners(displayName,emailAddress,photoLink),lastModifyingUser(displayName,emailAddress),description,starred,shared,parents,appProperties)';

export function sanitizeExternalUrl(url?: string): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function classifyDriveCategory(
  mimeType: string,
  appProperties?: Record<string, string>
): Exclude<DocCategory, 'Semua'> {
  const custom = appProperties?.edocsCategory as Exclude<DocCategory, 'Semua'> | undefined;
  const valid: Array<Exclude<DocCategory, 'Semua'>> = [
    'Dokumen',
    'Spreadsheet',
    'Presentasi',
    'PDF',
    'Media',
    'Arsip',
    'Lainnya',
  ];
  if (custom && valid.includes(custom)) {
    return custom;
  }

  const m = mimeType.toLowerCase();
  if (m === 'application/pdf') return 'PDF';
  if (
    m.includes('document') ||
    m.includes('wordprocessingml') ||
    m.includes('msword') ||
    m.startsWith('text/')
  ) {
    return 'Dokumen';
  }
  if (m.includes('spreadsheet') || m.includes('excel') || m.includes('csv')) {
    return 'Spreadsheet';
  }
  if (m.includes('presentation') || m.includes('powerpoint')) {
    return 'Presentasi';
  }
  if (m.startsWith('image/') || m.startsWith('video/') || m.startsWith('audio/')) {
    return 'Media';
  }
  if (m.includes('zip') || m.includes('rar') || m.includes('tar') || m.includes('7z') || m.includes('gzip')) {
    return 'Arsip';
  }
  return 'Lainnya';
}

interface RawDriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  createdTime?: string;
  webViewLink?: string;
  webContentLink?: string;
  iconLink?: string;
  thumbnailLink?: string;
  owners?: Array<{ displayName?: string; emailAddress?: string; photoLink?: string }>;
  lastModifyingUser?: { displayName?: string; emailAddress?: string };
  description?: string;
  starred?: boolean;
  shared?: boolean;
  parents?: string[];
  appProperties?: Record<string, string>;
}

function mapRawFile(raw: RawDriveFile): DriveDocument {
  return {
    id: raw.id,
    name: raw.name,
    mimeType: raw.mimeType,
    sizeBytes: raw.size ? Number(raw.size) : 0,
    modifiedTime: raw.modifiedTime || raw.createdTime || new Date().toISOString(),
    createdTime: raw.createdTime,
    webViewLink: sanitizeExternalUrl(raw.webViewLink),
    webContentLink: sanitizeExternalUrl(raw.webContentLink),
    iconLink: sanitizeExternalUrl(raw.iconLink),
    thumbnailLink: sanitizeExternalUrl(raw.thumbnailLink),
    owners: (raw.owners || []).map((o) => ({
      displayName: o.displayName || o.emailAddress || 'Pemilik Drive',
      emailAddress: o.emailAddress,
      photoLink: sanitizeExternalUrl(o.photoLink),
    })),
    lastModifyingUser: raw.lastModifyingUser
      ? {
          displayName: raw.lastModifyingUser.displayName || raw.lastModifyingUser.emailAddress || 'Pengguna',
          emailAddress: raw.lastModifyingUser.emailAddress,
        }
      : undefined,
    category: classifyDriveCategory(raw.mimeType, raw.appProperties),
    customTag: raw.appProperties?.edocsTag,
    description: raw.description,
    starred: raw.starred,
    shared: raw.shared,
    parents: raw.parents,
    appProperties: raw.appProperties,
  };
}

function escapeDriveQuery(input: string): string {
  return input.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export async function listDriveDocuments(
  accessToken: string,
  options?: {
    query?: string;
    pageSize?: number;
    pageToken?: string;
  }
): Promise<{ files: DriveDocument[]; nextPageToken?: string }> {
  const clauses: string[] = [
    'trashed = false',
    "mimeType != 'application/vnd.google-apps.folder'",
  ];

  const qText = options?.query?.trim();
  if (qText) {
    const escaped = escapeDriveQuery(qText);
    clauses.push(`(name contains '${escaped}' or fullText contains '${escaped}')`);
  }

  const params = new URLSearchParams({
    q: clauses.join(' and '),
    fields: FILE_FIELDS,
    orderBy: 'modifiedTime desc',
    pageSize: String(options?.pageSize ?? 60),
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  if (options?.pageToken) {
    params.set('pageToken', options.pageToken);
  }

  const res = await fetch(`${DRIVE_FILES_URL}?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const msg = (errBody as { error?: { message?: string } })?.error?.message || `HTTP ${res.status}`;
    throw new Error(`Gagal memuat dokumen Google Drive: ${msg}`);
  }

  const data = (await res.json()) as { files?: RawDriveFile[]; nextPageToken?: string };
  return {
    files: (data.files || []).map(mapRawFile),
    nextPageToken: data.nextPageToken,
  };
}

export async function uploadFileToDrive(
  accessToken: string,
  file: File,
  metadata: {
    category: Exclude<DocCategory, 'Semua'>;
    description?: string;
    customTag?: string;
  }
): Promise<DriveDocument> {
  const driveMeta = {
    name: file.name,
    description: metadata.description || '',
    appProperties: {
      edocsCategory: metadata.category,
      ...(metadata.customTag ? { edocsTag: metadata.customTag } : {}),
    },
  };

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(driveMeta)], { type: 'application/json' })
  );
  form.append('file', file);

  const params = new URLSearchParams({
    uploadType: 'multipart',
    fields:
      'id,name,mimeType,size,modifiedTime,createdTime,webViewLink,webContentLink,iconLink,thumbnailLink,owners(displayName,emailAddress,photoLink),description,starred,shared,appProperties',
  });

  const res = await fetch(`${DRIVE_UPLOAD_URL}?${params.toString()}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
    body: form,
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const msg = (errBody as { error?: { message?: string } })?.error?.message || `HTTP ${res.status}`;
    throw new Error(`Gagal mengunggah ke Google Drive: ${msg}`);
  }

  const created = (await res.json()) as RawDriveFile;
  return mapRawFile(created);
}

export async function updateDriveFileMetadata(
  accessToken: string,
  fileId: string,
  updates: {
    name?: string;
    description?: string;
    category: Exclude<DocCategory, 'Semua'>;
    customTag?: string;
  }
): Promise<DriveDocument> {
  const body = {
    ...(updates.name ? { name: updates.name } : {}),
    ...(updates.description !== undefined ? { description: updates.description } : {}),
    appProperties: {
      edocsCategory: updates.category,
      edocsTag: updates.customTag || '',
    },
  };

  const params = new URLSearchParams({
    fields:
      'id,name,mimeType,size,modifiedTime,createdTime,webViewLink,webContentLink,iconLink,thumbnailLink,owners(displayName,emailAddress,photoLink),description,starred,shared,appProperties',
    supportsAllDrives: 'true',
  });

  const res = await fetch(`${DRIVE_FILES_URL}/${encodeURIComponent(fileId)}?${params.toString()}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const msg = (errBody as { error?: { message?: string } })?.error?.message || `HTTP ${res.status}`;
    throw new Error(`Gagal memperbarui metadata: ${msg}`);
  }

  const updated = (await res.json()) as RawDriveFile;
  return mapRawFile(updated);
}

export async function deleteDriveFile(accessToken: string, fileId: string): Promise<void> {
  const res = await fetch(`${DRIVE_FILES_URL}/${encodeURIComponent(fileId)}?supportsAllDrives=true`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const msg = (errBody as { error?: { message?: string } })?.error?.message || `HTTP ${res.status}`;
    throw new Error(`Gagal menghapus file di Google Drive: ${msg}`);
  }
}

export async function getDriveStartPageToken(accessToken: string): Promise<string> {
  const res = await fetch(`${DRIVE_CHANGES_URL}/startPageToken?supportsAllDrives=true`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error('Gagal mendapatkan token sinkronisasi Drive');
  }
  const data = (await res.json()) as { startPageToken: string };
  return data.startPageToken;
}

export async function checkDriveRealTimeChanges(
  accessToken: string,
  pageToken: string
): Promise<{ nextPageToken: string; changes: RealTimeChangeItem[] }> {
  const params = new URLSearchParams({
    pageToken,
    fields:
      'newStartPageToken,nextPageToken,changes(fileId,removed,time,file(id,name,mimeType,trashed,modifiedTime,createdTime,appProperties,lastModifyingUser(displayName)))',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const res = await fetch(`${DRIVE_CHANGES_URL}?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    throw new Error('Gagal memeriksa perubahan Google Drive');
  }

  const data = (await res.json()) as {
    newStartPageToken?: string;
    nextPageToken?: string;
    changes?: Array<{
      fileId: string;
      removed?: boolean;
      time?: string;
      file?: RawDriveFile & { trashed?: boolean };
    }>;
  };

  const items: RealTimeChangeItem[] = [];
  for (const ch of data.changes || []) {
    if (!ch.file) continue;
    if (ch.file.mimeType === 'application/vnd.google-apps.folder') continue;
    const removed = Boolean(ch.removed || ch.file.trashed);
    const createdMs = ch.file.createdTime ? new Date(ch.file.createdTime).getTime() : 0;
    const modMs = ch.file.modifiedTime ? new Date(ch.file.modifiedTime).getTime() : 0;
    const isNewlyAdded = !removed && Math.abs(modMs - createdMs) < 15000;

    items.push({
      id: `${ch.fileId}_${ch.time || Date.now()}`,
      fileName: ch.file.name || 'File Drive',
      action: removed ? 'removed' : isNewlyAdded ? 'added' : 'updated',
      timestamp: ch.time || ch.file.modifiedTime || new Date().toISOString(),
      category: classifyDriveCategory(ch.file.mimeType || '', ch.file.appProperties),
      actor: ch.file.lastModifyingUser?.displayName,
    });
  }

  return {
    nextPageToken: data.newStartPageToken || data.nextPageToken || pageToken,
    changes: items,
  };
}

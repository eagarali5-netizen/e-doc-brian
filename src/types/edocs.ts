export type UserRole = 'Admin' | 'Editor' | 'Viewer';

export type DocCategory =
  | 'Semua'
  | 'Dokumen'
  | 'Spreadsheet'
  | 'Presentasi'
  | 'PDF'
  | 'Media'
  | 'Arsip'
  | 'Lainnya';

export interface WorkspaceUser {
  id: string;
  name: string;
  username?: string;
  email: string;
  role: UserRole;
  allowedCategories: DocCategory[];
  avatarUrl?: string;
  authType: 'google' | 'workspace';
  createdAt: string;
  lastActiveAt?: string;
}

export interface AuthSession {
  sessionToken: string;
  user: WorkspaceUser;
}

export interface DriveDocument {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  modifiedTime: string;
  createdTime?: string;
  webViewLink?: string;
  webContentLink?: string;
  iconLink?: string;
  thumbnailLink?: string;
  owners: Array<{ displayName: string; emailAddress?: string; photoLink?: string }>;
  lastModifyingUser?: { displayName: string; emailAddress?: string };
  category: Exclude<DocCategory, 'Semua'>;
  customTag?: string;
  description?: string;
  starred?: boolean;
  shared?: boolean;
  parents?: string[];
  appProperties?: Record<string, string>;
}

export interface AppsScriptConfig {
  webAppUrl: string;
  deploymentLabel: string;
  enabled: boolean;
  lastCheckedAt?: string;
}

export interface RealTimeChangeItem {
  id: string;
  fileName: string;
  action: 'added' | 'updated' | 'removed';
  timestamp: string;
  category: Exclude<DocCategory, 'Semua'>;
  actor?: string;
}

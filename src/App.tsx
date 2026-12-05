import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  UploadCloud,
  RefreshCw,
  FolderSearch,
  LayoutGrid,
  List,
  Shield,
  Code2,
  LogOut,
  Sun,
  Moon,
  Clock,
  FileText,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Menu,
  X,
} from 'lucide-react';
import {
  initGoogleAuth,
  googleSignIn,
  googleLogout,
} from './services/googleAuth';
import {
  listDriveDocuments,
  uploadFileToDrive,
  updateDriveFileMetadata,
  deleteDriveFile,
  getDriveStartPageToken,
  checkDriveRealTimeChanges,
} from './services/driveApi';
import { LoginView } from './components/LoginView';
import { DocumentRow, formatBytes } from './components/DocumentRow';
import { UploadModal } from './components/UploadModal';
import { MetadataEditModal } from './components/MetadataEditModal';
import { ConfirmDeleteModal } from './components/ConfirmDeleteModal';
import { RoleAccessPanel } from './components/RoleAccessPanel';
import { AppsScriptPanel } from './components/AppsScriptPanel';
import { parseJsonSafe } from './utils/safeFetch';
import type {
  AuthSession,
  DocCategory,
  DriveDocument,
  RealTimeChangeItem,
} from './types/edocs';

type ActiveSection = 'dashboard' | 'access' | 'apps-script';

const CATEGORIES: DocCategory[] = [
  'Semua',
  'Dokumen',
  'Spreadsheet',
  'Presentasi',
  'PDF',
  'Media',
  'Arsip',
  'Lainnya',
];

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca file'));
    reader.readAsDataURL(file);
  });
}

export default function App() {
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    }
    return false;
  });

  // Auth & token state (strictly kept in React state / memory)
  const [session, setSession] = useState<AuthSession | null>(null);
  const [googleToken, setGoogleToken] = useState<string | null>(null);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Apps Script backend availability
  const [appsScriptEnabled, setAppsScriptEnabled] = useState(false);

  // Navigation & UI state
  const [activeSection, setActiveSection] = useState<ActiveSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'threads' | 'table'>('threads');

  // Documents & Search state
  const [documents, setDocuments] = useState<DriveDocument[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [docsError, setDocsError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<DocCategory>('Semua');

  // Real-time Google Drive change tracking
  const [autoSyncSeconds, setAutoSyncSeconds] = useState<number>(15);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [isSyncingNow, setIsSyncingNow] = useState(false);
  const [recentChanges, setRecentChanges] = useState<RealTimeChangeItem[]>([]);
  const changePageTokenRef = useRef<string | null>(null);

  // Modals
  const [uploadOpen, setUploadOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState<DriveDocument | null>(null);
  const [deletingDoc, setDeletingDoc] = useState<DriveDocument | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);

  // Apply dark mode class cleanly on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [isDark]);

  // Keyboard shortcut Cmd/Ctrl + K for instant search focus
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setActiveSection('dashboard');
        setTimeout(() => searchInputRef.current?.focus(), 40);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Debounce search query for fast Drive querying
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery);
    }, 260);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Listen to Firebase Auth state (clears memory token on logout)
  useEffect(() => {
    const unsub = initGoogleAuth(
      (_user, token) => {
        setGoogleToken(token);
      },
      () => {
        setGoogleToken(null);
      }
    );
    return () => unsub();
  }, []);

  // Check if Apps Script backend is enabled for team access
  useEffect(() => {
    if (!session) return;
    let active = true;
    fetch('/api/apps-script/config', {
      headers: { Authorization: `Bearer ${session.sessionToken}` },
    })
      .then((res) => parseJsonSafe<{ config?: { enabled?: boolean; hasUrl?: boolean } }>(res))
      .then((data) => {
        if (!active) return;
        setAppsScriptEnabled(Boolean(data.config?.enabled && data.config?.hasUrl));
      })
      .catch(() => {
        // Ignore transient config check errors
      });
    return () => {
      active = false;
    };
  }, [session, activeSection]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  }, []);

  const handleGoogleLogin = async () => {
    setIsGoogleLoading(true);
    setAuthError(null);
    try {
      const { accessToken } = await googleSignIn();
      const res = await fetch('/api/auth/google-session', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const data = await parseJsonSafe<AuthSession & { error?: string }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Gagal membuat sesi ruang kerja');
      }
      setGoogleToken(accessToken);
      setSession(data);
      setActiveSection('dashboard');
      changePageTokenRef.current = null;
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : 'Gagal masuk dengan Google';
      if (rawMsg.includes('auth/unauthorized-domain')) {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'domain ini';
        setAuthError(
          `Domain "${host}" belum diizinkan di Firebase Authentication. Tambahkan "${host}" di Firebase Console > Authentication > Settings > Authorized domains.`
        );
      } else if (rawMsg.includes('auth/popup-closed-by-user')) {
        setAuthError('Jendela login Google ditutup sebelum selesai.');
      } else if (rawMsg.includes('auth/popup-blocked')) {
        setAuthError('Pop-up login Google diblokir oleh browser. Izinkan pop-up untuk situs ini lalu coba lagi.');
      } else {
        setAuthError(rawMsg);
      }
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const handleConnectDriveForWorkspaceUser = async () => {
    setIsGoogleLoading(true);
    try {
      const { accessToken } = await googleSignIn();
      setGoogleToken(accessToken);
      changePageTokenRef.current = null;
      showToast('Google Drive berhasil terhubung secara real-time.');
    } catch (err) {
      setDocsError(err instanceof Error ? err.message : 'Gagal menghubungkan Google Drive');
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const handleLogout = async () => {
    await googleLogout();
    setGoogleToken(null);
    setSession(null);
    setDocuments([]);
    setRecentChanges([]);
    setAppsScriptEnabled(false);
    setActiveSection('dashboard');
    changePageTokenRef.current = null;
  };

  // Load documents from direct Google Drive OAuth OR via Apps Script Backend
  const fetchDocuments = useCallback(
    async (silent = false) => {
      if (!session) return;
      if (!googleToken && !appsScriptEnabled) return;

      if (!silent) setLoadingDocs(true);
      setDocsError(null);
      try {
        if (googleToken) {
          const result = await listDriveDocuments(googleToken, {
            query: debouncedQuery,
            pageSize: 60,
          });
          setDocuments(result.files);
          setLastSyncedAt(new Date().toISOString());

          if (!changePageTokenRef.current) {
            const startToken = await getDriveStartPageToken(googleToken);
            changePageTokenRef.current = startToken;
          }
        } else if (appsScriptEnabled) {
          const res = await fetch('/api/apps-script/proxy', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${session.sessionToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              action: 'search',
              query: debouncedQuery,
              category: 'Semua',
            }),
          });
          const data = await parseJsonSafe<{
            ok?: boolean;
            files?: DriveDocument[];
            error?: string;
          }>(res);
          if (!res.ok || data.error || data.ok === false) {
            throw new Error(data.error || 'Gagal memuat dokumen dari Apps Script');
          }
          setDocuments(Array.isArray(data.files) ? data.files : []);
          setLastSyncedAt(new Date().toISOString());
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal memuat file Google Drive';
        setDocsError(msg);
      } finally {
        if (!silent) setLoadingDocs(false);
      }
    },
    [session, googleToken, appsScriptEnabled, debouncedQuery]
  );

  useEffect(() => {
    if (session && (googleToken || appsScriptEnabled)) {
      fetchDocuments(false);
    }
  }, [session, googleToken, appsScriptEnabled, fetchDocuments]);

  // Real-Time Google Drive Change Watcher (Automatic Polling)
  const checkRealTimeDrive = useCallback(async () => {
    if (!session) return;
    if (!googleToken && !appsScriptEnabled) return;
    setIsSyncingNow(true);
    try {
      if (googleToken) {
        if (!changePageTokenRef.current) {
          changePageTokenRef.current = await getDriveStartPageToken(googleToken);
        }
        const { nextPageToken, changes } = await checkDriveRealTimeChanges(
          googleToken,
          changePageTokenRef.current
        );
        changePageTokenRef.current = nextPageToken;
        setLastSyncedAt(new Date().toISOString());

        if (changes.length > 0) {
          setRecentChanges((prev) => [...changes, ...prev].slice(0, 12));
          await fetchDocuments(true);
          showToast(`${changes.length} pembaruan file terdeteksi di Google Drive.`);
        }
      } else if (appsScriptEnabled) {
        await fetchDocuments(true);
      }
    } catch {
      // Keep UI resilient on transient polling errors
    } finally {
      setIsSyncingNow(false);
    }
  }, [session, googleToken, appsScriptEnabled, fetchDocuments, showToast]);

  useEffect(() => {
    if (!session || (!googleToken && !appsScriptEnabled) || autoSyncSeconds <= 0) return;
    const interval = setInterval(() => {
      checkRealTimeDrive();
    }, autoSyncSeconds * 1000);
    return () => clearInterval(interval);
  }, [session, googleToken, appsScriptEnabled, autoSyncSeconds, checkRealTimeDrive]);

  // Client-side RBAC + Category + Metadata filtering
  const visibleDocuments = useMemo(() => {
    if (!session) return [];
    const allowed = session.user.allowedCategories;
    const hasAll = allowed.includes('Semua');

    return documents.filter((doc) => {
      if (!hasAll && !allowed.includes(doc.category)) {
        return false;
      }
      if (selectedCategory !== 'Semua' && doc.category !== selectedCategory) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = doc.name.toLowerCase().includes(q);
        const matchCat = doc.category.toLowerCase().includes(q);
        const matchTag = (doc.customTag || '').toLowerCase().includes(q);
        const matchDesc = (doc.description || '').toLowerCase().includes(q);
        const matchOwner = doc.owners.some((o) =>
          (o.displayName + ' ' + (o.emailAddress || '')).toLowerCase().includes(q)
        );
        return matchName || matchCat || matchTag || matchDesc || matchOwner || debouncedQuery === searchQuery;
      }
      return true;
    });
  }, [documents, session, selectedCategory, searchQuery, debouncedQuery]);

  const categoryCounts = useMemo(() => {
    const counts: Record<DocCategory, number> = {
      Semua: 0,
      Dokumen: 0,
      Spreadsheet: 0,
      Presentasi: 0,
      PDF: 0,
      Media: 0,
      Arsip: 0,
      Lainnya: 0,
    };
    if (!session) return counts;
    const allowed = session.user.allowedCategories;
    const hasAll = allowed.includes('Semua');

    for (const d of documents) {
      if (!hasAll && !allowed.includes(d.category)) continue;
      counts.Semua += 1;
      counts[d.category] = (counts[d.category] || 0) + 1;
    }
    return counts;
  }, [documents, session]);

  const totalStorageBytes = useMemo(
    () => visibleDocuments.reduce((acc, d) => acc + (d.sizeBytes || 0), 0),
    [visibleDocuments]
  );

  // Handlers for Upload, Metadata Edit, and Delete
  const handleUploadFile = async (payload: {
    file: File;
    category: Exclude<DocCategory, 'Semua'>;
    description: string;
    customTag: string;
  }) => {
    if (!session) return;

    if (googleToken) {
      const created = await uploadFileToDrive(googleToken, payload.file, {
        category: payload.category,
        description: payload.description,
        customTag: payload.customTag,
      });
      setDocuments((prev) => [created, ...prev]);
      setRecentChanges((prev) => [
        {
          id: `up_${created.id}`,
          fileName: created.name,
          action: 'added',
          timestamp: new Date().toISOString(),
          category: created.category,
          actor: session.user.name,
        },
        ...prev.slice(0, 11),
      ]);
      showToast(`File "${created.name}" berhasil diunggah ke Google Drive.`);
      return;
    }

    if (appsScriptEnabled) {
      const contentBase64 = await fileToBase64(payload.file);
      const res = await fetch('/api/apps-script/proxy', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.sessionToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'upload',
          fileName: payload.file.name,
          mimeType: payload.file.type || 'application/octet-stream',
          category: payload.category,
          contentBase64,
        }),
      });
      const data = await parseJsonSafe<{ ok?: boolean; file?: DriveDocument; error?: string }>(res);
      if (!res.ok || data.error || !data.file) {
        throw new Error(data.error || 'Gagal mengunggah melalui Apps Script');
      }
      setDocuments((prev) => [data.file!, ...prev]);
      showToast(`File "${data.file.name}" berhasil diunggah via Apps Script.`);
      return;
    }

    throw new Error('Hubungkan Google Drive atau aktifkan Backend Apps Script untuk mengunggah file.');
  };

  const handleSaveMetadata = async (
    fileId: string,
    updates: {
      name: string;
      category: Exclude<DocCategory, 'Semua'>;
      description: string;
      customTag: string;
    }
  ) => {
    if (!googleToken) {
      throw new Error('Masuk dengan Google Drive untuk mengubah metadata file secara langsung.');
    }
    const updated = await updateDriveFileMetadata(googleToken, fileId, updates);
    setDocuments((prev) => prev.map((d) => (d.id === fileId ? updated : d)));
    showToast(`Metadata "${updated.name}" diperbarui.`);
  };

  const handleConfirmDelete = async (doc: DriveDocument) => {
    if (!session) return;
    if (googleToken) {
      await deleteDriveFile(googleToken, doc.id);
    } else if (appsScriptEnabled) {
      const res = await fetch('/api/apps-script/proxy', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.sessionToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'delete', fileId: doc.id }),
      });
      const data = await parseJsonSafe<{ ok?: boolean; error?: string }>(res);
      if (!res.ok || data.error) {
        throw new Error(data.error || 'Gagal menghapus file melalui Apps Script');
      }
    } else {
      setDocsError('Token Google Drive atau Apps Script diperlukan untuk menghapus dokumen.');
      return;
    }

    setDocuments((prev) => prev.filter((d) => d.id !== doc.id));
    setRecentChanges((prev) => [
      {
        id: `del_${doc.id}_${Date.now()}`,
        fileName: doc.name,
        action: 'removed',
        timestamp: new Date().toISOString(),
        category: doc.category,
        actor: session.user.name,
      },
      ...prev.slice(0, 11),
    ]);
    showToast(`File "${doc.name}" dihapus dari Google Drive.`);
  };

  // Unauthenticated view
  if (!session) {
    return (
      <LoginView
        isDark={isDark}
        onToggleTheme={() => setIsDark((d) => !d)}
        onGoogleLogin={handleGoogleLogin}
        onWorkspaceSession={(sess) => {
          setSession(sess);
          setActiveSection('dashboard');
        }}
        isGoogleLoading={isGoogleLoading}
        errorMessage={authError}
      />
    );
  }

  const isAdmin = session.user.role === 'Admin';
  const canUpload = session.user.role === 'Admin' || session.user.role === 'Editor';
  const availableCategoryTabs = session.user.allowedCategories.includes('Semua')
    ? CATEGORIES
    : CATEGORIES.filter((c) => session.user.allowedCategories.includes(c));

  const sectionTitle =
    activeSection === 'dashboard'
      ? 'Pencarian Dokumen'
      : activeSection === 'access'
      ? isAdmin
        ? 'Pengaturan User & Peran'
        : 'Info Akses Saya'
      : 'Setting Apps Script';

  return (
    <div className="min-h-screen bg-[#F2F2F7] dark:bg-[#000000] text-[#1C1C1E] dark:text-[#F5F5F7] flex flex-col lg:flex-row transition-colors duration-200">
      {/* Desktop Left Sidebar — Houses Workspace + Credentials Settings */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white/85 dark:bg-[#1C1C1E]/90 backdrop-blur-2xl border-r border-black/[0.07] dark:border-white/[0.08] p-5 justify-between z-30">
        <div>
          {/* Brand Lockup */}
          <div className="flex items-center gap-3 px-2 pb-5 border-b border-black/[0.06] dark:border-white/[0.08]">
            <div className="w-10 h-10 rounded-[12px] bg-[#007AFF] flex items-center justify-center text-white shrink-0">
              <FolderSearch className="w-5 h-5" />
            </div>
            <div className="leading-tight min-w-0">
              <div className="font-display font-extrabold text-lg tracking-tight">E-Docs</div>
              <div className="text-[11px] font-medium text-[#6E6E73] dark:text-[#98989D]">
                develop by Brian
              </div>
            </div>
          </div>

          {/* Primary Workspace Nav */}
          <div className="mt-5">
            <div className="px-3 mb-2 text-[11px] font-semibold text-[#8E8E93] tracking-tight">
              Ruang Kerja
            </div>
            <nav className="space-y-1">
              <button
                type="button"
                onClick={() => setActiveSection('dashboard')}
                className={`w-full h-10 px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap ${
                  activeSection === 'dashboard'
                    ? 'bg-[#007AFF] text-white'
                    : 'text-[#3A3A3C] dark:text-[#AEAEB2] hover:bg-[#F2F2F7] dark:hover:bg-[#2C2C2E]'
                }`}
              >
                <FolderSearch className="w-4 h-4 shrink-0" />
                <span>Dashboard Dokumen</span>
              </button>
            </nav>
          </div>

          {/* Credentials & Settings Section (Strictly in Left Menu) */}
          <div className="mt-6 pt-5 border-t border-black/[0.06] dark:border-white/[0.08]">
            <div className="px-3 mb-2 text-[11px] font-semibold text-[#8E8E93] tracking-tight">
              Kredensial & Pengaturan
            </div>
            <nav className="space-y-1">
              <button
                type="button"
                onClick={() => setActiveSection('access')}
                className={`w-full h-10 px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap ${
                  activeSection === 'access'
                    ? 'bg-[#007AFF] text-white'
                    : 'text-[#3A3A3C] dark:text-[#AEAEB2] hover:bg-[#F2F2F7] dark:hover:bg-[#2C2C2E]'
                }`}
              >
                <Shield className="w-4 h-4 shrink-0" />
                <span>{isAdmin ? 'Pengaturan User' : 'Info Akses Saya'}</span>
              </button>

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setActiveSection('apps-script')}
                  className={`w-full h-10 px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap ${
                    activeSection === 'apps-script'
                      ? 'bg-[#007AFF] text-white'
                      : 'text-[#3A3A3C] dark:text-[#AEAEB2] hover:bg-[#F2F2F7] dark:hover:bg-[#2C2C2E]'
                  }`}
                >
                  <Code2 className="w-4 h-4 shrink-0" />
                  <span>Setting Apps Script</span>
                </button>
              )}
            </nav>
          </div>

          {/* Real-Time Sync Interval Selector */}
          <div className="mt-6 pt-5 border-t border-black/[0.06] dark:border-white/[0.08] px-2 space-y-2">
            <div className="flex items-center justify-between text-xs font-medium text-[#6E6E73] dark:text-[#98989D]">
              <span>Cek Otomatis Drive</span>
              <Clock className="w-3.5 h-3.5" />
            </div>
            <select
              aria-label="Interval sinkronisasi otomatis Google Drive"
              value={autoSyncSeconds}
              onChange={(e) => setAutoSyncSeconds(Number(e.target.value))}
              className="w-full h-9 px-2.5 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.07] dark:border-white/[0.09] text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
            >
              <option value={15}>Setiap 15 detik</option>
              <option value={30}>Setiap 30 detik</option>
              <option value={60}>Setiap 1 menit</option>
              <option value={0}>Manual saja</option>
            </select>
          </div>
        </div>

        {/* User Profile & Logout */}
        <div className="pt-4 border-t border-black/[0.06] dark:border-white/[0.08] space-y-3">
          <div className="flex items-center gap-3 px-1">
            {session.user.avatarUrl ? (
              <img
                src={session.user.avatarUrl}
                alt={session.user.name}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-full object-cover shrink-0 border border-black/10 dark:border-white/10"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-[#007AFF]/15 text-[#007AFF] font-display font-bold text-sm flex items-center justify-center shrink-0">
                {session.user.name.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="font-display font-semibold text-sm truncate">{session.user.name}</div>
              <div className="text-[11px] text-[#6E6E73] dark:text-[#98989D] truncate">
                {session.user.role} · {session.user.email}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="w-full h-9 px-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] text-xs font-medium text-[#FF3B30] flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar Sesi</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen pb-20 lg:pb-8">
        {/* Clean Top Header Bar (Settings stay strictly in left menu) */}
        <header className="sticky top-0 z-20 h-14 bg-white/80 dark:bg-[#1C1C1E]/80 backdrop-blur-xl border-b border-black/[0.07] dark:border-white/[0.08] px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden p-2 -ml-1 rounded-xl hover:bg-black/5 dark:hover:bg-white/10"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="font-display font-bold text-base tracking-tight whitespace-nowrap shrink-0">
              E-Docs
            </div>
            <span className="hidden sm:inline text-[#8E8E93]" aria-hidden="true">
              /
            </span>
            <span className="hidden sm:inline text-sm text-[#6E6E73] dark:text-[#98989D] truncate">
              {sectionTitle}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              aria-label={isDark ? 'Mode terang' : 'Mode gelap'}
              className="w-9 h-9 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] flex items-center justify-center text-[#3A3A3C] dark:text-[#F5F5F7] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] transition-colors"
            >
              {isDark ? <Sun className="w-4 h-4 text-[#FF9F0A]" /> : <Moon className="w-4 h-4 text-[#007AFF]" />}
            </button>

            {canUpload && (
              <button
                type="button"
                onClick={() => setUploadOpen(true)}
                className="h-9 px-3.5 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white font-display font-semibold text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <UploadCloud className="w-4 h-4" />
                <span>Unggah File</span>
              </button>
            )}
          </div>
        </header>

        {/* Main Container */}
        <main className="w-full max-w-[1200px] mx-auto px-4 sm:px-6 pt-5 space-y-5 flex-1">
          {toastMessage && (
            <div className="px-4 py-3 rounded-2xl bg-[#1C1C1E] dark:bg-white text-white dark:text-[#1C1C1E] text-xs font-medium flex items-center gap-2 shadow-lg">
              <CheckCircle2 className="w-4 h-4 text-[#34C759] shrink-0" />
              <span>{toastMessage}</span>
            </div>
          )}

          {/* Prompt to attach Google Drive if user signed in via Email/Password and Apps Script is not active */}
          {!googleToken && !appsScriptEnabled && activeSection === 'dashboard' && (
            <div className="rounded-[22px] bg-white dark:bg-[#1C1C1E] border border-black/[0.07] dark:border-white/[0.09] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display font-bold text-base">
                  Hubungkan Sumber Dokumen Google Drive
                </h2>
                <p className="mt-1 text-xs text-[#6E6E73] dark:text-[#98989D]">
                  Anda masuk sebagai <strong>{session.user.role}</strong> ({session.user.email}). Hubungkan akun Google Drive Anda atau minta Admin mengaktifkan <strong>Setting Apps Script</strong> di menu kiri.
                </p>
              </div>
              <button
                type="button"
                onClick={handleConnectDriveForWorkspaceUser}
                disabled={isGoogleLoading}
                className="h-10 px-4 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white font-display font-semibold text-xs whitespace-nowrap shrink-0"
              >
                {isGoogleLoading ? 'Menghubungkan...' : 'Hubungkan Google Drive'}
              </button>
            </div>
          )}

          {activeSection === 'dashboard' && (
            <>
              {/* THREADS-INSPIRED BENTO GRID */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                {/* Bento Tile 1: Instant Search & Category Filter */}
                <section className="lg:col-span-8 rounded-[24px] bg-white dark:bg-[#1C1C1E] border border-black/[0.07] dark:border-white/[0.09] p-5 sm:p-6 flex flex-col justify-between">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                      <div>
                        <h1 className="font-display font-extrabold text-xl sm:text-2xl tracking-tight">
                          E-Docs Workspace
                        </h1>
                        <p className="text-xs text-[#6E6E73] dark:text-[#98989D]">
                          develop by Brian · Pencarian cepat kata kunci & metadata Google Drive
                        </p>
                      </div>
                      <div className="text-xs font-mono tabular-nums text-[#8E8E93]">
                        {visibleDocuments.length} dokumen
                      </div>
                    </div>

                    <div className="relative">
                      <Search className="w-4 h-4 text-[#8E8E93] absolute left-4 top-1/2 -translate-y-1/2" />
                      <input
                        ref={searchInputRef}
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Cari nama file, isi dokumen, pemilik, atau tag metadata... (⌘K)"
                        className="w-full h-12 pl-11 pr-4 rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.06] dark:border-white/[0.08] text-sm placeholder:text-[#8E8E93] focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                      />
                    </div>
                  </div>

                  {/* Interactive Category Filter Segmented Strip */}
                  <div className="mt-4 pt-4 border-t border-black/[0.06] dark:border-white/[0.07] flex items-center gap-1.5 overflow-x-auto pb-1">
                    {availableCategoryTabs.map((cat) => {
                      const active = selectedCategory === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setSelectedCategory(cat)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                            active
                              ? 'bg-[#1C1C1E] dark:bg-white text-white dark:text-[#1C1C1E]'
                              : 'bg-[#F2F2F7] dark:bg-[#2C2C2E] text-[#3A3A3C] dark:text-[#AEAEB2] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C]'
                          }`}
                        >
                          <span>{cat}</span>
                          <span className="font-mono tabular-nums opacity-75">
                            {categoryCounts[cat] ?? 0}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Bento Tile 2: Real-Time Drive Monitor + Metrics */}
                <section className="lg:col-span-4 rounded-[24px] bg-white dark:bg-[#1C1C1E] border border-black/[0.07] dark:border-white/[0.09] p-5 sm:p-6 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display font-bold text-base">Pemantauan Real-Time</h2>
                      <button
                        type="button"
                        onClick={() => checkRealTimeDrive()}
                        disabled={(!googleToken && !appsScriptEnabled) || isSyncingNow}
                        className="h-8 px-2.5 rounded-lg bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] text-xs font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isSyncingNow ? 'animate-spin text-[#007AFF]' : ''}`} />
                        <span>Cek Sekarang</span>
                      </button>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-3 py-3 border-y border-black/[0.06] dark:border-white/[0.07]">
                      <div>
                        <div className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">Total Ukuran</div>
                        <div className="font-display font-bold text-lg font-mono tabular-nums mt-0.5">
                          {formatBytes(totalStorageBytes)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">Peran Anda</div>
                        <div className="font-display font-bold text-lg text-[#007AFF] mt-0.5">
                          {session.user.role}
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 space-y-2 max-h-28 overflow-y-auto">
                      {recentChanges.length === 0 ? (
                        <p className="text-xs text-[#6E6E73] dark:text-[#98989D] leading-relaxed">
                          {googleToken || appsScriptEnabled
                            ? `Aktif memeriksa pembaruan Drive setiap ${autoSyncSeconds > 0 ? `${autoSyncSeconds} detik` : 'manual'}.`
                            : 'Menunggu koneksi Google Drive atau Apps Script.'}
                        </p>
                      ) : (
                        recentChanges.slice(0, 4).map((ch) => (
                          <div
                            key={ch.id}
                            className="text-xs flex items-center justify-between gap-2 text-[#3A3A3C] dark:text-[#AEAEB2]"
                          >
                            <span className="truncate">
                              <strong className="font-medium">
                                {ch.action === 'added'
                                  ? 'Baru'
                                  : ch.action === 'updated'
                                  ? 'Diubah'
                                  : 'Dihapus'}
                              </strong>{' '}
                              · {ch.fileName}
                            </span>
                            <span className="font-mono tabular-nums text-[11px] text-[#8E8E93] shrink-0">
                              {new Date(ch.timestamp).toLocaleTimeString('id-ID', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="mt-3 pt-2 text-[11px] font-mono tabular-nums text-[#8E8E93] flex items-center justify-between">
                    <span>Terakhir sinkron</span>
                    <span>
                      {lastSyncedAt
                        ? new Date(lastSyncedAt).toLocaleTimeString('id-ID', {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })
                        : '-'}
                    </span>
                  </div>
                </section>
              </div>

              {/* Document Feed / Table Bento Container */}
              <section className="rounded-[24px] bg-white dark:bg-[#1C1C1E] border border-black/[0.07] dark:border-white/[0.09] overflow-hidden">
                <div className="px-5 py-3.5 border-b border-black/[0.06] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-sm font-display font-bold">
                    <FileText className="w-4 h-4 text-[#007AFF]" />
                    <span>Aliran Dokumen ({visibleDocuments.length})</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="inline-flex p-0.5 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E]">
                      <button
                        type="button"
                        onClick={() => setViewMode('threads')}
                        className={`px-2.5 py-1.5 rounded-[10px] text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                          viewMode === 'threads'
                            ? 'bg-white dark:bg-[#3A3A3C] text-[#1C1C1E] dark:text-white shadow-xs'
                            : 'text-[#6E6E73] dark:text-[#98989D]'
                        }`}
                      >
                        <LayoutGrid className="w-3.5 h-3.5" />
                        <span>Threads Feed</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode('table')}
                        className={`px-2.5 py-1.5 rounded-[10px] text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                          viewMode === 'table'
                            ? 'bg-white dark:bg-[#3A3A3C] text-[#1C1C1E] dark:text-white shadow-xs'
                            : 'text-[#6E6E73] dark:text-[#98989D]'
                        }`}
                      >
                        <List className="w-3.5 h-3.5" />
                        <span>Tabel</span>
                      </button>
                    </div>
                  </div>
                </div>

                {docsError && (
                  <div className="m-4 px-4 py-3 rounded-xl bg-[#FF3B30]/10 border border-[#FF3B30]/25 text-xs text-[#D70015] dark:text-[#FF6961] flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{docsError}</span>
                  </div>
                )}

                {loadingDocs ? (
                  <div className="p-5 space-y-3">
                    <div className="h-16 rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] animate-pulse" />
                    <div className="h-16 rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] animate-pulse" />
                    <div className="h-16 rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] animate-pulse" />
                  </div>
                ) : visibleDocuments.length === 0 ? (
                  <div className="py-14 px-6 text-center">
                    <Sparkles className="w-8 h-8 text-[#007AFF] mx-auto mb-3 opacity-80" />
                    <h3 className="font-display font-bold text-base">
                      {documents.length === 0
                        ? 'Belum ada dokumen termuat'
                        : 'Tidak ada dokumen yang cocok'}
                    </h3>
                    <p className="mt-1 text-xs text-[#6E6E73] dark:text-[#98989D] max-w-md mx-auto leading-relaxed">
                      {documents.length === 0
                        ? 'Pastikan akun Google Drive Anda terhubung atau aktifkan Backend Apps Script melalui menu sebelah kiri.'
                        : 'Coba ubah kata kunci pencarian atau pilih kategori dokumen lain.'}
                    </p>
                    {canUpload && (googleToken || appsScriptEnabled) && (
                      <button
                        type="button"
                        onClick={() => setUploadOpen(true)}
                        className="mt-4 h-10 px-4 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white font-display font-semibold text-xs inline-flex items-center gap-1.5"
                      >
                        <UploadCloud className="w-4 h-4" />
                        <span>Unggah File Pertama</span>
                      </button>
                    )}
                  </div>
                ) : viewMode === 'threads' ? (
                  <div>
                    {visibleDocuments.map((doc) => (
                      <DocumentRow
                        key={doc.id}
                        doc={doc}
                        userRole={session.user.role}
                        viewMode="threads"
                        onEditMetadata={(d) => setEditingDoc(d)}
                        onRequestDelete={(d) => setDeletingDoc(d)}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-black/[0.07] dark:border-white/[0.08] text-[11px] font-semibold text-[#6E6E73] dark:text-[#98989D]">
                          <th className="py-2.5 pl-4 pr-3">Nama Dokumen</th>
                          <th className="py-2.5 px-3">Kategori</th>
                          <th className="py-2.5 px-3">Pemilik</th>
                          <th className="py-2.5 px-3 text-right">Ukuran</th>
                          <th className="py-2.5 px-3 text-right">Diubah</th>
                          <th className="py-2.5 pl-3 pr-4 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleDocuments.map((doc) => (
                          <DocumentRow
                            key={doc.id}
                            doc={doc}
                            userRole={session.user.role}
                            viewMode="table"
                            onEditMetadata={(d) => setEditingDoc(d)}
                            onRequestDelete={(d) => setDeletingDoc(d)}
                          />
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}

          {activeSection === 'access' && (
            <RoleAccessPanel sessionToken={session.sessionToken} currentUser={session.user} />
          )}

          {activeSection === 'apps-script' && isAdmin && (
            <AppsScriptPanel
              sessionToken={session.sessionToken}
              userRole={session.user.role}
              onAppsScriptFilesLoaded={(files) => {
                setDocuments(files);
                setAppsScriptEnabled(true);
                setLastSyncedAt(new Date().toISOString());
                setActiveSection('dashboard');
              }}
            />
          )}
        </main>
      </div>

      {/* Mobile Left Drawer Menu */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[82vw] bg-white dark:bg-[#1C1C1E] h-full p-5 flex flex-col justify-between shadow-2xl z-10">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-black/[0.06] dark:border-white/[0.08]">
                <div>
                  <div className="font-display font-extrabold text-lg">E-Docs</div>
                  <div className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">develop by Brian</div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-2 rounded-full bg-[#F2F2F7] dark:bg-[#2C2C2E]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="mt-4 space-y-1">
                <div className="px-3 pb-1 text-[11px] font-semibold text-[#8E8E93]">Ruang Kerja</div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSection('dashboard');
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full h-11 px-3 rounded-xl flex items-center gap-3 text-sm font-medium ${
                    activeSection === 'dashboard'
                      ? 'bg-[#007AFF] text-white'
                      : 'hover:bg-[#F2F2F7] dark:hover:bg-[#2C2C2E]'
                  }`}
                >
                  <FolderSearch className="w-4 h-4" />
                  <span>Dashboard Dokumen</span>
                </button>

                <div className="px-3 pt-4 pb-1 text-[11px] font-semibold text-[#8E8E93]">
                  Kredensial & Pengaturan
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSection('access');
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full h-11 px-3 rounded-xl flex items-center gap-3 text-sm font-medium ${
                    activeSection === 'access'
                      ? 'bg-[#007AFF] text-white'
                      : 'hover:bg-[#F2F2F7] dark:hover:bg-[#2C2C2E]'
                  }`}
                >
                  <Shield className="w-4 h-4" />
                  <span>{isAdmin ? 'Pengaturan User' : 'Info Akses Saya'}</span>
                </button>

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSection('apps-script');
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full h-11 px-3 rounded-xl flex items-center gap-3 text-sm font-medium ${
                      activeSection === 'apps-script'
                        ? 'bg-[#007AFF] text-white'
                        : 'hover:bg-[#F2F2F7] dark:hover:bg-[#2C2C2E]'
                    }`}
                  >
                    <Code2 className="w-4 h-4" />
                    <span>Setting Apps Script</span>
                  </button>
                )}
              </div>
            </div>

            <div className="pt-4 border-t border-black/[0.06] dark:border-white/[0.08] space-y-3">
              <div className="text-xs">
                <div className="font-semibold">{session.user.name}</div>
                <div className="text-[#6E6E73] dark:text-[#98989D]">
                  {session.user.role} · {session.user.email}
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full h-10 rounded-xl bg-[#FF3B30]/10 text-[#FF3B30] text-xs font-semibold flex items-center justify-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                <span>Keluar Sesi</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation (Compact 54px, keeps settings inside left drawer) */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 h-[54px] bg-white/85 dark:bg-[#1C1C1E]/90 backdrop-blur-xl border-t border-black/[0.08] dark:border-white/[0.1] grid grid-cols-2 z-30">
        <button
          type="button"
          onClick={() => setActiveSection('dashboard')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            activeSection === 'dashboard' ? 'text-[#007AFF]' : 'text-[#8E8E93]'
          }`}
        >
          <FolderSearch className="w-4 h-4" />
          <span>Dokumen</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            activeSection !== 'dashboard' ? 'text-[#007AFF]' : 'text-[#8E8E93]'
          }`}
        >
          <Menu className="w-4 h-4" />
          <span>Menu Kredensial</span>
        </button>
      </nav>

      {/* Modals */}
      <UploadModal
        isOpen={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUpload={handleUploadFile}
        allowedCategories={session.user.allowedCategories}
      />

      <MetadataEditModal
        doc={editingDoc}
        onClose={() => setEditingDoc(null)}
        onSave={handleSaveMetadata}
      />

      <ConfirmDeleteModal
        doc={deletingDoc}
        onClose={() => setDeletingDoc(null)}
        onConfirmDelete={handleConfirmDelete}
      />
    </div>
  );
}

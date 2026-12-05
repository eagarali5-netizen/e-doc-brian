import React, { useEffect, useState } from 'react';
import {
  Shield,
  UserPlus,
  Trash2,
  Check,
  X,
  Pencil,
  Eye,
  EyeOff,
  KeyRound,
  Copy,
  UserCog,
} from 'lucide-react';
import { parseJsonSafe } from '../utils/safeFetch';
import type { DocCategory, UserRole, WorkspaceUser } from '../types/edocs';

interface RoleAccessPanelProps {
  sessionToken: string;
  currentUser: WorkspaceUser;
}

const ALL_CATS: DocCategory[] = [
  'Semua',
  'Dokumen',
  'Spreadsheet',
  'Presentasi',
  'PDF',
  'Media',
  'Arsip',
  'Lainnya',
];

const ROLES: UserRole[] = ['Editor', 'Viewer', 'Admin'];

function generateStrongPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

export const RoleAccessPanel: React.FC<RoleAccessPanelProps> = ({
  sessionToken,
  currentUser,
}) => {
  const [users, setUsers] = useState<WorkspaceUser[]>([]);
  const [isVercel, setIsVercel] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Admin self-credential settings (Username & Password)
  const [adminUsername, setAdminUsername] = useState(currentUser.username || 'admin');
  const [adminDisplayName, setAdminDisplayName] = useState(currentUser.name);
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPass, setShowAdminPass] = useState(false);
  const [savingAdminCreds, setSavingAdminCreds] = useState(false);

  // Add user form
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('Editor');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [selectedCats, setSelectedCats] = useState<DocCategory[]>(['Semua']);
  const [creating, setCreating] = useState(false);

  // Newly created credential banner for sharing
  const [createdCredentials, setCreatedCredentials] = useState<{
    name: string;
    username?: string;
    email: string;
    role: UserRole;
    password?: string;
  } | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  // Edit user modal
  const [editingUser, setEditingUser] = useState<WorkspaceUser | null>(null);
  const [editName, setEditName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('Editor');
  const [editCats, setEditCats] = useState<DocCategory[]>(['Semua']);
  const [editPassword, setEditPassword] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Inline confirm delete user
  const [pendingDeleteUser, setPendingDeleteUser] = useState<WorkspaceUser | null>(null);

  const isAdmin = currentUser.role === 'Admin';

  const loadUsers = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/users', {
        headers: { Authorization: `Bearer ${sessionToken}` },
      });
      const data = await parseJsonSafe<{
        users?: WorkspaceUser[];
        isVercel?: boolean;
        error?: string;
      }>(res);
      if (!res.ok) throw new Error(data.error || 'Gagal memuat daftar pengguna');
      setUsers(data.users || []);
      setIsVercel(Boolean(data.isVercel));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat pengguna');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, [sessionToken]);

  const toggleCategoryList = (current: DocCategory[], cat: DocCategory): DocCategory[] => {
    if (cat === 'Semua') return ['Semua'];
    const withoutAll = current.filter((c) => c !== 'Semua');
    const next = withoutAll.includes(cat)
      ? withoutAll.filter((c) => c !== cat)
      : [...withoutAll, cat];
    return next.length > 0 ? next : ['Semua'];
  };

  const handleSaveAdminCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setSavingAdminCreds(true);
    try {
      const res = await fetch('/api/auth/my-credentials', {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${sessionToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          username: adminUsername.trim(),
          name: adminDisplayName.trim(),
          password: adminPassword.trim() || undefined,
        }),
      });
      const data = await parseJsonSafe<{ user?: WorkspaceUser; error?: string }>(res);
      if (!res.ok) throw new Error(data.error || 'Gagal menyimpan kredensial Admin');
      if (data.user) {
        setUsers((prev) => prev.map((u) => (u.id === data.user!.id ? data.user! : u)));
      }
      setAdminPassword('');
      setFeedback(
        `Login Username Admin aktif! Anda kini bisa masuk via Google ATAU username "${adminUsername.trim()}".`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui kredensial Admin');
    } finally {
      setSavingAdminCreds(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setCreatedCredentials(null);
    setCreating(true);

    const cleanPassword = password.trim();
    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${sessionToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: name.trim(),
          username: username.trim() || undefined,
          email: email.trim(),
          role,
          allowedCategories: selectedCats,
          password: cleanPassword || undefined,
        }),
      });
      const data = await parseJsonSafe<{ user?: WorkspaceUser; error?: string }>(res);
      if (!res.ok) throw new Error(data.error || 'Gagal menambah pengguna');
      if (data.user) {
        setUsers((prev) => [...prev, data.user!]);
        setCreatedCredentials({
          name: data.user.name,
          username: data.user.username,
          email: data.user.email,
          role: data.user.role,
          password: cleanPassword || undefined,
        });
      }
      setName('');
      setUsername('');
      setEmail('');
      setPassword('');
      setRole('Editor');
      setSelectedCats(['Semua']);
      setFeedback('Pengguna baru berhasil ditambahkan dan siap masuk ke dashboard E-Docs.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah pengguna');
    } finally {
      setCreating(false);
    }
  };

  const openEditModal = (u: WorkspaceUser) => {
    setEditingUser(u);
    setEditName(u.name);
    setEditUsername(u.username || '');
    setEditRole(u.role);
    setEditCats(u.allowedCategories.length > 0 ? u.allowedCategories : ['Semua']);
    setEditPassword('');
  };

  const handleSaveEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setError(null);
    setFeedback(null);
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/users/${encodeURIComponent(editingUser.id)}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${sessionToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: editName.trim(),
          username: editUsername.trim(),
          role: editRole,
          allowedCategories: editCats,
          password: editPassword.trim() || undefined,
        }),
      });
      const data = await parseJsonSafe<{ user?: WorkspaceUser; error?: string }>(res);
      if (!res.ok) throw new Error(data.error || 'Gagal memperbarui pengguna');
      if (data.user) {
        setUsers((prev) => prev.map((u) => (u.id === editingUser.id ? data.user! : u)));
      }
      setFeedback(`Akses untuk ${editName.trim()} berhasil diperbarui.`);
      setEditingUser(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui pengguna');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!pendingDeleteUser) return;
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/users/${encodeURIComponent(pendingDeleteUser.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${sessionToken}` },
      });
      const data = await parseJsonSafe<{ error?: string }>(res);
      if (!res.ok) throw new Error(data.error || 'Gagal menghapus pengguna');
      setUsers((prev) => prev.filter((u) => u.id !== pendingDeleteUser.id));
      setFeedback(`Pengguna ${pendingDeleteUser.email} dihapus.`);
      setPendingDeleteUser(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus pengguna');
      setPendingDeleteUser(null);
    }
  };

  const handleCopyCredentials = async () => {
    if (!createdCredentials) return;
    const lines = [
      `Akses E-Docs (${createdCredentials.role})`,
      createdCredentials.username ? `Username: ${createdCredentials.username}` : '',
      `Email: ${createdCredentials.email}`,
      createdCredentials.password
        ? `Kata Sandi: ${createdCredentials.password}`
        : 'Metode Login: Sign in with Google menggunakan email tersebut',
    ]
      .filter(Boolean)
      .join('\n');
    await navigator.clipboard.writeText(lines);
    setCopiedCreds(true);
    setTimeout(() => setCopiedCreds(false), 2000);
  };

  return (
    <div className="space-y-5">
      {/* Admin Simple Username & Password Configuration Card */}
      {isAdmin && (
        <section className="rounded-[22px] bg-white dark:bg-[#1C1C1E] border border-black/[0.07] dark:border-white/[0.09] p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#007AFF]/12 text-[#007AFF] flex items-center justify-center shrink-0">
                <UserCog className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-display font-bold text-base">
                  Kredensial Login Admin (Username & Sandi)
                </h2>
                <p className="text-xs text-[#6E6E73] dark:text-[#98989D]">
                  Atur username dan sandi sederhana agar Anda bisa masuk lewat tab Username & Sandi selain Google Login.
                </p>
              </div>
            </div>
          </div>

          <form onSubmit={handleSaveAdminCredentials} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium mb-1 text-[#3A3A3C] dark:text-[#AEAEB2]">
                Nama Tampilan
              </label>
              <input
                type="text"
                required
                value={adminDisplayName}
                onChange={(e) => setAdminDisplayName(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.08] dark:border-white/[0.1] text-sm focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1 text-[#3A3A3C] dark:text-[#AEAEB2]">
                Username Admin
              </label>
              <input
                type="text"
                required
                minLength={3}
                value={adminUsername}
                onChange={(e) => setAdminUsername(e.target.value)}
                placeholder="admin"
                className="w-full h-10 px-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.08] dark:border-white/[0.1] text-sm focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1 text-[#3A3A3C] dark:text-[#AEAEB2]">
                Kata Sandi Baru (min. 6)
              </label>
              <div className="relative">
                <input
                  type={showAdminPass ? 'text' : 'password'}
                  minLength={6}
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="Isi sandi Admin"
                  className="w-full h-10 pl-3 pr-9 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.08] dark:border-white/[0.1] text-sm focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                />
                <button
                  type="button"
                  onClick={() => setShowAdminPass((s) => !s)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8E8E93]"
                >
                  {showAdminPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={savingAdminCreds}
              className="h-10 px-4 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white font-display font-semibold text-xs transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              {savingAdminCreds ? 'Menyimpan...' : 'Simpan Login Admin'}
            </button>
          </form>

          {isVercel && (
            <p className="mt-3 text-[11px] text-[#6E6E73] dark:text-[#98989D]">
              Catatan Vercel: Agar username & sandi Admin tetap permanen meski fungsi serverless restart, Anda juga dapat mengisi <code className="font-mono">ADMIN_USERNAME</code> dan <code className="font-mono">ADMIN_PASSCODE</code> di Environment Variables Vercel.
            </p>
          )}
        </section>
      )}

      {/* Role Capabilities Overview Bento */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-[22px] bg-white dark:bg-[#1C1C1E] border border-black/[0.07] dark:border-white/[0.09] p-5">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-base">Admin</h3>
            <span className="text-xs font-medium text-[#007AFF]">Akses Penuh</span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
            Mencari semua kategori, mengunggah dan mengubah metadata file, menghapus dokumen Drive, mengelola pengguna, serta mengatur Backend Apps Script.
          </p>
        </div>

        <div className="rounded-[22px] bg-white dark:bg-[#1C1C1E] border border-black/[0.07] dark:border-white/[0.09] p-5">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-base">Editor</h3>
            <span className="text-xs font-medium text-[#34C759]">Kontributor</span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
            Mencari dokumen pada kategori yang diizinkan, mengunggah file baru, dan memperbarui metadata tanpa akses kredensial Admin.
          </p>
        </div>

        <div className="rounded-[22px] bg-white dark:bg-[#1C1C1E] border border-black/[0.07] dark:border-white/[0.09] p-5">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-base">Viewer</h3>
            <span className="text-xs font-medium text-[#8E8E93]">Baca Saja</span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
            Melakukan pencarian cepat kata kunci & metadata, memfilter kategori yang diizinkan, serta membuka atau mengunduh dokumen tanpa hak ubah.
          </p>
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-2xl bg-[#FF3B30]/10 border border-[#FF3B30]/25 text-xs text-[#D70015] dark:text-[#FF6961]">
          {error}
        </div>
      )}
      {feedback && (
        <div className="px-4 py-3 rounded-2xl bg-[#34C759]/12 border border-[#34C759]/25 text-xs text-[#248A3D] dark:text-[#30D158] flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {createdCredentials && (
        <div className="rounded-[20px] bg-white dark:bg-[#1C1C1E] border border-[#007AFF]/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5 text-xs">
            <div className="font-display font-bold text-sm text-[#007AFF]">
              Kredensial Pengguna Baru Siap Digunakan
            </div>
            <div className="text-[#3A3A3C] dark:text-[#AEAEB2]">
              {createdCredentials.username && (
                <>
                  Username: <strong className="font-mono">{createdCredentials.username}</strong> ·{' '}
                </>
              )}
              Email: <strong className="font-mono">{createdCredentials.email}</strong> · Peran:{' '}
              <strong>{createdCredentials.role}</strong>
              {createdCredentials.password ? (
                <>
                  {' '}
                  · Sandi: <strong className="font-mono">{createdCredentials.password}</strong>
                </>
              ) : (
                ' · Masuk via Sign in with Google'
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={handleCopyCredentials}
            className="h-9 px-3.5 rounded-xl bg-[#007AFF]/10 text-[#007AFF] hover:bg-[#007AFF]/15 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {copiedCreds ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedCreds ? 'Tersalin' : 'Salin Akses'}</span>
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Team Members Table */}
        <section
          className={`${
            isAdmin ? 'lg:col-span-7' : 'lg:col-span-12'
          } rounded-[22px] bg-white dark:bg-[#1C1C1E] border border-black/[0.07] dark:border-white/[0.09] overflow-hidden`}
        >
          <div className="px-5 py-4 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Shield className="w-4 h-4 text-[#007AFF]" />
              <h2 className="font-display font-bold text-base">Daftar Pengguna & Peran</h2>
            </div>
            <span className="text-xs font-mono tabular-nums text-[#8E8E93]">
              {users.length} anggota
            </span>
          </div>

          {loading ? (
            <div className="p-6 space-y-3">
              <div className="h-10 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] animate-pulse" />
              <div className="h-10 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] animate-pulse" />
            </div>
          ) : (
            <div className="divide-y divide-black/[0.06] dark:divide-white/[0.07]">
              {users.map((u) => {
                const isSelf = u.id === currentUser.id;
                return (
                  <div
                    key={u.id}
                    className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-display font-semibold text-sm flex items-center gap-2">
                        <span className="truncate">{u.name}</span>
                        {u.username && (
                          <span className="text-[11px] font-mono text-[#6E6E73] dark:text-[#98989D]">
                            @{u.username}
                          </span>
                        )}
                        {isSelf && (
                          <span className="text-[11px] font-medium text-[#007AFF]">
                            (Anda)
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-xs text-[#6E6E73] dark:text-[#98989D] flex flex-wrap items-center gap-x-2">
                        <span>{u.email}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-[#1C1C1E] dark:text-[#F5F5F7]">{u.role}</span>
                        <span aria-hidden="true">·</span>
                        <span>Kategori: {u.allowedCategories.join(', ')}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => openEditModal(u)}
                          title="Edit Peran & Akses"
                          className="h-8 px-2.5 rounded-lg bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                      )}

                      {isAdmin && !isSelf && (
                        <button
                          type="button"
                          onClick={() => setPendingDeleteUser(u)}
                          title="Hapus Pengguna"
                          className="p-2 rounded-lg text-[#FF3B30] hover:bg-[#FF3B30]/10 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Admin Add User Form */}
        {isAdmin && (
          <section className="lg:col-span-5 rounded-[22px] bg-white dark:bg-[#1C1C1E] border border-black/[0.07] dark:border-white/[0.09] p-5">
            <div className="flex items-center gap-2 mb-1">
              <UserPlus className="w-4 h-4 text-[#007AFF]" />
              <h2 className="font-display font-bold text-base">Tambah Pengguna Baru</h2>
            </div>
            <p className="text-xs text-[#6E6E73] dark:text-[#98989D] mb-4">
              Tambahkan Editor atau Viewer agar tim dapat masuk menggunakan Username/Email & Sandi atau Google.
            </p>

            <form onSubmit={handleCreateUser} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1 text-[#3A3A3C] dark:text-[#AEAEB2]">
                    Nama Lengkap
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Budi Santoso"
                    className="w-full h-10 px-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.08] dark:border-white/[0.1] text-sm focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1 text-[#3A3A3C] dark:text-[#AEAEB2]">
                    Username (opsional)
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="budi"
                    className="w-full h-10 px-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.08] dark:border-white/[0.1] text-sm focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1 text-[#3A3A3C] dark:text-[#AEAEB2]">
                  Email Pengguna
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="budi@perusahaan.com"
                  className="w-full h-10 px-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.08] dark:border-white/[0.1] text-sm focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1 text-[#3A3A3C] dark:text-[#AEAEB2]">
                  Peran Akses
                </label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full h-10 px-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.08] dark:border-white/[0.1] text-sm focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r} {r === 'Editor' ? '(Unggah & Edit)' : r === 'Viewer' ? '(Baca Saja)' : '(Akses Penuh)'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-[#3A3A3C] dark:text-[#AEAEB2]">
                    Kata Sandi Login
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setPassword(generateStrongPassword());
                      setShowPassword(true);
                    }}
                    className="text-[11px] font-semibold text-[#007AFF] hover:underline inline-flex items-center gap-1"
                  >
                    <KeyRound className="w-3 h-3" />
                    <span>Buat Sandi</span>
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min. 6 karakter (kosongkan jika via Google)"
                    className="w-full h-10 pl-3 pr-10 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.08] dark:border-white/[0.1] text-sm focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Sembunyikan sandi' : 'Lihat sandi'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8E8E93] hover:text-[#1C1C1E] dark:hover:text-white"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1.5 text-[#3A3A3C] dark:text-[#AEAEB2]">
                  Kategori yang Diizinkan
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_CATS.map((cat) => {
                    const active = selectedCats.includes(cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedCats((prev) => toggleCategoryList(prev, cat))}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-[#007AFF] text-white'
                            : 'bg-[#F2F2F7] dark:bg-[#2C2C2E] text-[#3A3A3C] dark:text-[#AEAEB2] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C]'
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                disabled={creating}
                className="w-full h-10 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white font-display font-semibold text-sm transition-colors disabled:opacity-50"
              >
                {creating ? 'Menambahkan...' : 'Tambahkan Pengguna'}
              </button>
            </form>
          </section>
        )}
      </div>

      {/* Edit User Modal */}
      {editingUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-[24px] bg-white dark:bg-[#1C1C1E] border border-black/[0.08] dark:border-white/[0.12] p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-black/[0.06] dark:border-white/[0.08]">
              <div>
                <h3 className="font-display font-bold text-base">Edit Akses Pengguna</h3>
                <p className="text-xs text-[#6E6E73] dark:text-[#98989D]">{editingUser.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="w-8 h-8 rounded-full bg-[#F2F2F7] dark:bg-[#2C2C2E] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditUser} className="mt-4 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Nama Lengkap</label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.08] dark:border-white/[0.1] text-sm focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Username</label>
                  <input
                    type="text"
                    value={editUsername}
                    onChange={(e) => setEditUsername(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.08] dark:border-white/[0.1] text-sm focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Peran</label>
                <select
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value as UserRole)}
                  className="w-full h-10 px-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.08] dark:border-white/[0.1] text-sm focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">
                  Reset Kata Sandi (opsional)
                </label>
                <input
                  type="password"
                  minLength={6}
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  placeholder="Kosongkan jika tidak diubah"
                  className="w-full h-10 px-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.08] dark:border-white/[0.1] text-sm focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1.5">Kategori yang Diizinkan</label>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_CATS.map((cat) => {
                    const active = editCats.includes(cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setEditCats((prev) => toggleCategoryList(prev, cat))}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-[#007AFF] text-white'
                            : 'bg-[#F2F2F7] dark:bg-[#2C2C2E] text-[#3A3A3C] dark:text-[#AEAEB2]'
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="h-9 px-4 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] text-xs font-medium"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="h-9 px-4 rounded-xl bg-[#007AFF] text-white text-xs font-semibold disabled:opacity-50"
                >
                  {savingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation dialog for deleting user */}
      {pendingDeleteUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-sm"
          role="alertdialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-[24px] bg-white dark:bg-[#1C1C1E] border border-black/[0.08] dark:border-white/[0.12] p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-display font-bold text-base">Hapus Akses Pengguna?</h3>
              <button
                type="button"
                onClick={() => setPendingDeleteUser(null)}
                className="p-1.5 rounded-full hover:bg-[#F2F2F7] dark:hover:bg-[#2C2C2E]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#6E6E73] dark:text-[#98989D] leading-relaxed">
              Pengguna <strong>{pendingDeleteUser.name}</strong> ({pendingDeleteUser.email}) akan kehilangan akses ke ruang kerja E-Docs.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteUser(null)}
                className="h-9 px-3.5 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] text-xs font-medium"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteUser}
                className="h-9 px-3.5 rounded-xl bg-[#FF3B30] text-white text-xs font-semibold"
              >
                Hapus Pengguna
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

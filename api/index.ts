import express from 'express';
import type { Express, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AppsScriptConfig, DocCategory, UserRole, WorkspaceUser } from '../src/types/edocs';

interface StoredUserRecord extends WorkspaceUser {
  passwordHash?: string;
}

interface WorkspaceStore {
  users: StoredUserRecord[];
  appsScript: AppsScriptConfig;
  auditLog: Array<{ id: string; actorEmail: string; action: string; detail: string; at: string }>;
}

interface TokenPayload {
  uid: string;
  email: string;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  authUser?: StoredUserRecord;
}

const ALL_CATEGORIES: DocCategory[] = [
  'Semua',
  'Dokumen',
  'Spreadsheet',
  'Presentasi',
  'PDF',
  'Media',
  'Arsip',
  'Lainnya',
];

function isValidAppsScriptUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'script.google.com' || host === 'script.googleusercontent.com';
  } catch {
    return false;
  }
}

export function createApp(): Express {
  const app = express();

  const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
  const PRIMARY_ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'eagarali5@gmail.com').toLowerCase().trim();
  const ENV_ADMIN_USERNAME = (process.env.ADMIN_USERNAME || 'admin').toLowerCase().trim();
  const ENV_APPS_SCRIPT_URL = (process.env.APPS_SCRIPT_URL || '').trim();

  // On Vercel, process.cwd() is read-only; use os.tmpdir() to prevent EROFS crashes
  const IS_VERCEL = Boolean(process.env.VERCEL);
  const DATA_DIR = IS_VERCEL
    ? path.join(os.tmpdir(), 'edocs-data')
    : path.resolve(process.cwd(), 'data');
  const STORE_FILE = path.resolve(DATA_DIR, 'workspace-store.json');

  let memoryFallbackStore: WorkspaceStore | null = null;

  function saveStore(store: WorkspaceStore): void {
    memoryFallbackStore = store;
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(STORE_FILE, JSON.stringify(store, null, 2), 'utf-8');
    } catch {
      // Keep in-memory store if filesystem is unavailable
    }
  }

  function ensureStore(): WorkspaceStore {
    if (memoryFallbackStore) {
      return memoryFallbackStore;
    }
    try {
      if (fs.existsSync(STORE_FILE)) {
        const raw = fs.readFileSync(STORE_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as WorkspaceStore;
        if (Array.isArray(parsed.users) && parsed.appsScript) {
          if (!parsed.appsScript.webAppUrl && ENV_APPS_SCRIPT_URL && isValidAppsScriptUrl(ENV_APPS_SCRIPT_URL)) {
            parsed.appsScript.webAppUrl = ENV_APPS_SCRIPT_URL;
            parsed.appsScript.enabled = true;
          }
          memoryFallbackStore = parsed;
          return parsed;
        }
      }
    } catch {
      // Fallback to initial store
    }

    const hasEnvScript = Boolean(ENV_APPS_SCRIPT_URL && isValidAppsScriptUrl(ENV_APPS_SCRIPT_URL));
    const initial: WorkspaceStore = {
      users: [
        {
          id: 'usr_brian_admin',
          name: 'Brian (Owner)',
          username: ENV_ADMIN_USERNAME,
          email: PRIMARY_ADMIN_EMAIL,
          role: 'Admin',
          allowedCategories: [...ALL_CATEGORIES],
          authType: 'google',
          createdAt: new Date().toISOString(),
        },
      ],
      appsScript: {
        webAppUrl: hasEnvScript ? ENV_APPS_SCRIPT_URL : '',
        deploymentLabel: 'E-Docs Apps Script Engine',
        enabled: hasEnvScript,
      },
      auditLog: [],
    };
    saveStore(initial);
    return initial;
  }

  function hashPassword(password: string): string {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${derived}`;
  }

  function verifyPassword(password: string, storedHash: string): boolean {
    const parts = storedHash.split(':');
    if (parts.length !== 2) return false;
    const [salt, keyHex] = parts;
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derivedBuf = crypto.scryptSync(password, salt, 64);
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
  }

  function signSessionToken(user: StoredUserRecord): string {
    const payload: TokenPayload = {
      uid: user.id,
      email: user.email,
      exp: Date.now() + 1000 * 60 * 60 * 12,
    };
    const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
    const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
    return `${encoded}.${sig}`;
  }

  function verifySessionToken(token: string): TokenPayload | null {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }
    try {
      const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as TokenPayload;
      if (!payload.uid || !payload.email || payload.exp < Date.now()) {
        return null;
      }
      return payload;
    } catch {
      return null;
    }
  }

  function sanitizeUser(record: StoredUserRecord): WorkspaceUser {
    const { passwordHash: _ignored, ...safeUser } = record;
    return safeUser;
  }

  function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Sesi login diperlukan' });
      return;
    }
    const token = authHeader.slice(7).trim();
    const payload = verifySessionToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir' });
      return;
    }
    const store = ensureStore();
    const found = store.users.find((u) => u.id === payload.uid && u.email === payload.email);
    if (!found) {
      res.status(401).json({ error: 'Pengguna tidak ditemukan dalam ruang kerja' });
      return;
    }
    req.authUser = found;
    next();
  }

  function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
    if (!req.authUser || req.authUser.role !== 'Admin') {
      res.status(403).json({ error: 'Akses ditolak: hanya Admin yang dapat melakukan tindakan ini' });
      return;
    }
    next();
  }

  app.use(express.json({ limit: '15mb' }));

  app.get('/api/auth/bootstrap-status', (_req: Request, res: Response) => {
    const store = ensureStore();
    const hasPasswordAdmin = store.users.some((u) => u.role === 'Admin' && Boolean(u.passwordHash));
    const hasEnvAdminPasscode = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
    res.json({
      hasPasswordAdmin: hasPasswordAdmin || hasEnvAdminPasscode,
      primaryAdminEmail: PRIMARY_ADMIN_EMAIL,
      suggestedAdminUsername: ENV_ADMIN_USERNAME,
      isVercel: IS_VERCEL,
    });
  });

  app.post('/api/auth/bootstrap-admin', (req: Request, res: Response) => {
    const { name, username, email, password } = req.body as {
      name?: string;
      username?: string;
      email?: string;
      password?: string;
    };
    const cleanUsername = (username || '').toLowerCase().trim();
    const cleanEmail = (email || (cleanUsername ? `${cleanUsername}@edocs.local` : PRIMARY_ADMIN_EMAIL))
      .toLowerCase()
      .trim();

    if ((!cleanUsername && !email) || !password || password.length < 6) {
      res.status(400).json({ error: 'Username atau email serta kata sandi minimal 6 karakter wajib diisi' });
      return;
    }

    const store = ensureStore();
    const hasPasswordAdmin = store.users.some((u) => u.role === 'Admin' && Boolean(u.passwordHash));
    const hasEnvAdminPasscode = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
    if (hasPasswordAdmin || hasEnvAdminPasscode) {
      res.status(409).json({ error: 'Akun Admin sudah terdaftar. Silakan masuk menggunakan username/email dan sandi.' });
      return;
    }

    let existing = store.users.find(
      (u) => u.email === cleanEmail || (cleanUsername && u.username === cleanUsername) || u.id === 'usr_brian_admin'
    );
    if (existing) {
      existing.passwordHash = hashPassword(password);
      existing.role = 'Admin';
      existing.allowedCategories = [...ALL_CATEGORIES];
      if (cleanUsername) existing.username = cleanUsername;
      if (email && email.trim()) existing.email = cleanEmail;
      if (name && name.trim()) existing.name = name.trim();
      existing.lastActiveAt = new Date().toISOString();
    } else {
      existing = {
        id: `usr_${crypto.randomUUID().slice(0, 8)}`,
        name: (name && name.trim()) || cleanUsername || cleanEmail.split('@')[0],
        username: cleanUsername || 'admin',
        email: cleanEmail,
        role: 'Admin',
        allowedCategories: [...ALL_CATEGORIES],
        authType: 'workspace',
        passwordHash: hashPassword(password),
        createdAt: new Date().toISOString(),
        lastActiveAt: new Date().toISOString(),
      };
      store.users.push(existing);
    }
    saveStore(store);

    const sessionToken = signSessionToken(existing);
    res.status(201).json({
      sessionToken,
      user: sanitizeUser(existing),
    });
  });

  app.post('/api/auth/google-session', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Token Google tidak disertakan' });
      return;
    }
    const googleToken = authHeader.slice(7).trim();
    try {
      const googleRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${googleToken}` },
      });
      if (!googleRes.ok) {
        res.status(401).json({ error: 'Token Google tidak valid atau telah kedaluwarsa' });
        return;
      }
      const profile = (await googleRes.json()) as {
        email?: string;
        name?: string;
        picture?: string;
      };
      if (!profile.email) {
        res.status(401).json({ error: 'Email Google tidak tersedia pada profil' });
        return;
      }

      const cleanEmail = profile.email.toLowerCase().trim();
      const store = ensureStore();
      let userRecord = store.users.find((u) => u.email === cleanEmail);

      if (!userRecord) {
        const isPrimaryOwner = cleanEmail === PRIMARY_ADMIN_EMAIL || store.users.length === 0;
        userRecord = {
          id: `usr_${crypto.randomUUID().slice(0, 8)}`,
          name: profile.name || cleanEmail.split('@')[0],
          username: isPrimaryOwner ? ENV_ADMIN_USERNAME : cleanEmail.split('@')[0],
          email: cleanEmail,
          role: isPrimaryOwner ? 'Admin' : 'Viewer',
          allowedCategories: isPrimaryOwner ? [...ALL_CATEGORIES] : ['Semua', 'Dokumen', 'PDF'],
          avatarUrl: profile.picture,
          authType: 'google',
          createdAt: new Date().toISOString(),
          lastActiveAt: new Date().toISOString(),
        };
        store.users.push(userRecord);
      } else {
        userRecord.name = profile.name || userRecord.name;
        if (profile.picture) userRecord.avatarUrl = profile.picture;
        userRecord.lastActiveAt = new Date().toISOString();
      }

      saveStore(store);
      const sessionToken = signSessionToken(userRecord);
      res.json({
        sessionToken,
        user: sanitizeUser(userRecord),
      });
    } catch {
      res.status(502).json({ error: 'Gagal memverifikasi akun Google' });
    }
  });

  // Login using Username OR Email + Password
  app.post('/api/auth/login', (req: Request, res: Response) => {
    const { identifier, email, password } = req.body as {
      identifier?: string;
      email?: string;
      password?: string;
    };
    const rawId = (identifier || email || '').toLowerCase().trim();
    if (!rawId || !password) {
      res.status(400).json({ error: 'Username/email dan kata sandi wajib diisi' });
      return;
    }

    const store = ensureStore();
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();

    if (envPasscode && (rawId === PRIMARY_ADMIN_EMAIL || rawId === ENV_ADMIN_USERNAME)) {
      const passBuf = Buffer.from(password);
      const envBuf = Buffer.from(envPasscode);
      if (passBuf.length === envBuf.length && crypto.timingSafeEqual(passBuf, envBuf)) {
        let adminRecord = store.users.find(
          (u) => u.email === PRIMARY_ADMIN_EMAIL || u.username === ENV_ADMIN_USERNAME
        );
        if (!adminRecord) {
          adminRecord = {
            id: 'usr_brian_admin',
            name: 'Brian (Admin)',
            username: ENV_ADMIN_USERNAME,
            email: PRIMARY_ADMIN_EMAIL,
            role: 'Admin',
            allowedCategories: [...ALL_CATEGORIES],
            authType: 'workspace',
            createdAt: new Date().toISOString(),
            lastActiveAt: new Date().toISOString(),
          };
          store.users.push(adminRecord);
        } else {
          adminRecord.lastActiveAt = new Date().toISOString();
        }
        saveStore(store);
        res.json({ sessionToken: signSessionToken(adminRecord), user: sanitizeUser(adminRecord) });
        return;
      }
    }

    const found = store.users.find(
      (u) => u.email === rawId || (u.username && u.username.toLowerCase() === rawId)
    );
    if (!found || !found.passwordHash || !verifyPassword(password, found.passwordHash)) {
      res.status(401).json({ error: 'Username/email atau kata sandi tidak sesuai' });
      return;
    }

    found.lastActiveAt = new Date().toISOString();
    saveStore(store);
    res.json({
      sessionToken: signSessionToken(found),
      user: sanitizeUser(found),
    });
  });

  // Update current Admin's own simple Username & Password from Dashboard Settings
  app.patch('/api/auth/my-credentials', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const { username, password, name } = req.body as {
      username?: string;
      password?: string;
      name?: string;
    };
    const cleanUsername = (username || '').toLowerCase().trim();
    if (!cleanUsername || cleanUsername.length < 3) {
      res.status(400).json({ error: 'Username minimal 3 karakter' });
      return;
    }
    if (/\s/.test(cleanUsername)) {
      res.status(400).json({ error: 'Username tidak boleh mengandung spasi' });
      return;
    }

    const store = ensureStore();
    const conflict = store.users.find(
      (u) => u.id !== req.authUser!.id && u.username?.toLowerCase() === cleanUsername
    );
    if (conflict) {
      res.status(409).json({ error: 'Username tersebut sudah dipakai pengguna lain' });
      return;
    }

    const target = store.users.find((u) => u.id === req.authUser!.id);
    if (!target) {
      res.status(404).json({ error: 'Akun tidak ditemukan' });
      return;
    }

    target.username = cleanUsername;
    if (name && name.trim()) {
      target.name = name.trim();
    }
    if (password && password.trim()) {
      if (password.trim().length < 6) {
        res.status(400).json({ error: 'Kata sandi baru minimal 6 karakter' });
        return;
      }
      target.passwordHash = hashPassword(password.trim());
    } else if (!target.passwordHash) {
      res.status(400).json({ error: 'Masukkan kata sandi baru minimal 6 karakter untuk mengaktifkan login username' });
      return;
    }

    store.auditLog.unshift({
      id: `log_${crypto.randomUUID().slice(0, 8)}`,
      actorEmail: target.email,
      action: 'Update Kredensial Admin',
      detail: `Username: ${target.username}`,
      at: new Date().toISOString(),
    });
    store.auditLog = store.auditLog.slice(0, 40);
    saveStore(store);

    res.json({ user: sanitizeUser(target) });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: sanitizeUser(req.authUser!) });
  });

  app.get('/api/users', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const store = ensureStore();
    if (req.authUser!.role === 'Admin') {
      res.json({ users: store.users.map(sanitizeUser), isVercel: IS_VERCEL });
      return;
    }
    res.json({
      users: store.users.map((u) => ({
        id: u.id,
        name: u.name,
        username: u.username,
        email: u.email,
        role: u.role,
        allowedCategories: u.allowedCategories,
        avatarUrl: u.avatarUrl,
        authType: u.authType,
        createdAt: u.createdAt,
      })),
      isVercel: IS_VERCEL,
    });
  });

  app.post('/api/users', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const { name, username, email, role, allowedCategories, password } = req.body as {
      name?: string;
      username?: string;
      email?: string;
      role?: UserRole;
      allowedCategories?: DocCategory[];
      password?: string;
    };

    if (!name || !email || !role || !['Admin', 'Editor', 'Viewer'].includes(role)) {
      res.status(400).json({ error: 'Nama, email, dan peran pengguna (Admin/Editor/Viewer) wajib diisi' });
      return;
    }

    const cleanEmail = email.toLowerCase().trim();
    const cleanUsername = (username || cleanEmail.split('@')[0]).toLowerCase().trim();
    const store = ensureStore();

    if (store.users.some((u) => u.email === cleanEmail)) {
      res.status(409).json({ error: 'Email tersebut sudah terdaftar dalam tim E-Docs' });
      return;
    }
    if (cleanUsername && store.users.some((u) => u.username?.toLowerCase() === cleanUsername)) {
      res.status(409).json({ error: 'Username tersebut sudah digunakan pengguna lain' });
      return;
    }

    if (password && password.length < 6) {
      res.status(400).json({ error: 'Kata sandi pengguna minimal 6 karakter' });
      return;
    }

    const validCats = Array.isArray(allowedCategories) && allowedCategories.length > 0
      ? allowedCategories.filter((c) => ALL_CATEGORIES.includes(c))
      : [...ALL_CATEGORIES];

    const newUser: StoredUserRecord = {
      id: `usr_${crypto.randomUUID().slice(0, 8)}`,
      name: name.trim(),
      username: cleanUsername || undefined,
      email: cleanEmail,
      role,
      allowedCategories: validCats,
      authType: password ? 'workspace' : 'google',
      passwordHash: password ? hashPassword(password) : undefined,
      createdAt: new Date().toISOString(),
    };

    store.users.push(newUser);
    store.auditLog.unshift({
      id: `log_${crypto.randomUUID().slice(0, 8)}`,
      actorEmail: req.authUser!.email,
      action: 'Tambah Pengguna',
      detail: `${newUser.username || newUser.email} (${newUser.role})`,
      at: new Date().toISOString(),
    });
    store.auditLog = store.auditLog.slice(0, 40);
    saveStore(store);

    res.status(201).json({ user: sanitizeUser(newUser) });
  });

  app.patch('/api/users/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const targetId = req.params.id;
    const { role, allowedCategories, name, username, password } = req.body as {
      role?: UserRole;
      allowedCategories?: DocCategory[];
      name?: string;
      username?: string;
      password?: string;
    };

    const store = ensureStore();
    const target = store.users.find((u) => u.id === targetId);
    if (!target) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan' });
      return;
    }

    if (role && ['Admin', 'Editor', 'Viewer'].includes(role)) {
      if (target.role === 'Admin' && role !== 'Admin') {
        const adminCount = store.users.filter((u) => u.role === 'Admin').length;
        if (adminCount <= 1) {
          res.status(400).json({ error: 'Minimal harus ada satu Admin aktif di E-Docs' });
          return;
        }
      }
      target.role = role;
    }

    if (Array.isArray(allowedCategories) && allowedCategories.length > 0) {
      target.allowedCategories = allowedCategories.filter((c) => ALL_CATEGORIES.includes(c));
    }

    if (name && name.trim()) {
      target.name = name.trim();
    }

    if (username !== undefined) {
      const cleanU = username.toLowerCase().trim();
      if (cleanU) {
        const conflict = store.users.find((u) => u.id !== target.id && u.username?.toLowerCase() === cleanU);
        if (conflict) {
          res.status(409).json({ error: 'Username tersebut sudah dipakai pengguna lain' });
          return;
        }
        target.username = cleanU;
      }
    }

    if (password) {
      if (password.length < 6) {
        res.status(400).json({ error: 'Kata sandi baru minimal 6 karakter' });
        return;
      }
      target.passwordHash = hashPassword(password);
    }

    store.auditLog.unshift({
      id: `log_${crypto.randomUUID().slice(0, 8)}`,
      actorEmail: req.authUser!.email,
      action: 'Ubah Peran/Akses',
      detail: `${target.email} -> ${target.role}`,
      at: new Date().toISOString(),
    });
    store.auditLog = store.auditLog.slice(0, 40);
    saveStore(store);

    res.json({ user: sanitizeUser(target) });
  });

  app.delete('/api/users/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const targetId = req.params.id;
    const store = ensureStore();
    const target = store.users.find((u) => u.id === targetId);
    if (!target) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan' });
      return;
    }
    if (target.id === req.authUser!.id) {
      res.status(400).json({ error: 'Tidak dapat menghapus akun yang sedang aktif digunakan' });
      return;
    }
    if (target.role === 'Admin') {
      const adminCount = store.users.filter((u) => u.role === 'Admin').length;
      if (adminCount <= 1) {
        res.status(400).json({ error: 'Tidak dapat menghapus satu-satunya Admin' });
        return;
      }
    }

    store.users = store.users.filter((u) => u.id !== targetId);
    store.auditLog.unshift({
      id: `log_${crypto.randomUUID().slice(0, 8)}`,
      actorEmail: req.authUser!.email,
      action: 'Hapus Pengguna',
      detail: target.email,
      at: new Date().toISOString(),
    });
    store.auditLog = store.auditLog.slice(0, 40);
    saveStore(store);

    res.json({ ok: true });
  });

  app.get('/api/apps-script/config', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const store = ensureStore();
    if (req.authUser!.role === 'Admin') {
      res.json({
        config: { ...store.appsScript, hasUrl: Boolean(store.appsScript.webAppUrl) },
        auditLog: store.auditLog.slice(0, 12),
      });
      return;
    }
    res.json({
      config: {
        webAppUrl: '',
        deploymentLabel: store.appsScript.deploymentLabel,
        enabled: store.appsScript.enabled,
        hasUrl: Boolean(store.appsScript.webAppUrl),
        lastCheckedAt: store.appsScript.lastCheckedAt,
      },
      auditLog: [],
    });
  });

  app.put('/api/apps-script/config', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const { webAppUrl, deploymentLabel, enabled } = req.body as Partial<AppsScriptConfig>;
    const store = ensureStore();

    const cleanUrl = (webAppUrl || '').trim();
    if (cleanUrl && !isValidAppsScriptUrl(cleanUrl)) {
      res.status(400).json({
        error: 'URL Apps Script harus menggunakan HTTPS dan berasal dari domain script.google.com atau script.googleusercontent.com',
      });
      return;
    }

    store.appsScript = {
      webAppUrl: cleanUrl,
      deploymentLabel: (deploymentLabel || 'E-Docs Apps Script Engine').trim(),
      enabled: Boolean(enabled && cleanUrl),
      lastCheckedAt: cleanUrl ? new Date().toISOString() : undefined,
    };
    saveStore(store);
    res.json({ config: store.appsScript });
  });

  app.post('/api/apps-script/proxy', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const { action, query, category, fileName, mimeType, contentBase64, fileId } = req.body as {
      action?: 'search' | 'upload' | 'ping' | 'updateCategory' | 'delete';
      query?: string;
      category?: string;
      fileName?: string;
      mimeType?: string;
      contentBase64?: string;
      fileId?: string;
    };

    if (!action) {
      res.status(400).json({ error: 'Parameter action diperlukan' });
      return;
    }

    if ((action === 'upload' || action === 'updateCategory') && req.authUser!.role === 'Viewer') {
      res.status(403).json({ error: 'Peran Viewer hanya memiliki akses baca' });
      return;
    }
    if (action === 'delete' && req.authUser!.role !== 'Admin') {
      res.status(403).json({ error: 'Hanya Admin yang dapat menghapus dokumen' });
      return;
    }

    const store = ensureStore();
    const targetUrl = store.appsScript.webAppUrl;
    if (!targetUrl || !isValidAppsScriptUrl(targetUrl)) {
      res.status(400).json({ error: 'URL Web App Apps Script belum dikonfigurasi oleh Admin' });
      return;
    }

    if (targetUrl.endsWith('/dev')) {
      res.status(400).json({
        error:
          'URL Apps Script Anda berakhiran /dev (mode uji browser). Harap gunakan URL Web App deployment resmi yang berakhiran /exec.',
      });
      return;
    }

    try {
      const upstreamRes = await fetch(targetUrl, {
        method: 'POST',
        redirect: 'follow',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          action,
          query: query || '',
          category: category || 'Semua',
          fileName,
          mimeType,
          contentBase64,
          fileId,
          actorEmail: req.authUser!.email,
          actorRole: req.authUser!.role,
        }),
      });

      const text = await upstreamRes.text();
      const trimmed = text.trimStart();

      if (trimmed.startsWith('<')) {
        const isLoginPage =
          text.includes('accounts.google.com') ||
          text.includes('ServiceLogin') ||
          text.includes('Sign in');
        res.status(502).json({
          error: isLoginPage
            ? 'Apps Script mengembalikan halaman login Google (HTML), bukan JSON. Di editor Apps Script, pastikan Deploy -> Manage deployments -> "Who has access" dipilih "Anyone" (Siapa saja), lalu gunakan URL berakhiran /exec.'
            : 'Apps Script mengembalikan halaman HTML error, bukan JSON. Jalankan fungsi testAuth() di editor Apps Script untuk memberi izin DriveApp, lalu buat deployment baru (/exec).',
        });
        return;
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(text) as Record<string, unknown>;
      } catch {
        res.status(502).json({
          error: 'Respons dari Apps Script bukan JSON yang valid. Periksa kembali kode Code.gs Anda.',
        });
        return;
      }

      if (
        action === 'search' &&
        Array.isArray(parsed.files) &&
        req.authUser!.role !== 'Admin' &&
        !req.authUser!.allowedCategories.includes('Semua')
      ) {
        const allowed = new Set(req.authUser!.allowedCategories);
        const filtered = (parsed.files as Array<{ category?: DocCategory }>).filter(
          (f) => f.category && allowed.has(f.category)
        );
        parsed.files = filtered;
        parsed.count = filtered.length;
      }

      store.appsScript.lastCheckedAt = new Date().toISOString();
      saveStore(store);
      res.status(upstreamRes.ok ? 200 : 502).json(parsed);
    } catch {
      res.status(502).json({ error: 'Tidak dapat menghubungi endpoint Apps Script. Pastikan deployment aktif.' });
    }
  });

  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan' });
  });

  app.use((err: Error, req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api/')) {
      res.status(500).json({ error: err.message || 'Terjadi kesalahan pada server API' });
      return;
    }
    next(err);
  });

  return app;
}

const app = createApp();
export default app;

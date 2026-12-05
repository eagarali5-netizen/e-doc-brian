import React, { useEffect, useState } from 'react';
import { Code2, Copy, Check, Download, Play, Save, AlertTriangle } from 'lucide-react';
import { APPS_SCRIPT_CODE_GS } from '../services/appsScriptTemplate';
import { parseJsonSafe } from '../utils/safeFetch';
import type { AppsScriptConfig, DriveDocument, UserRole } from '../types/edocs';

interface AppsScriptPanelProps {
  sessionToken: string;
  userRole: UserRole;
  onAppsScriptFilesLoaded?: (files: DriveDocument[]) => void;
}

export const AppsScriptPanel: React.FC<AppsScriptPanelProps> = ({
  sessionToken,
  userRole,
  onAppsScriptFilesLoaded,
}) => {
  const [config, setConfig] = useState<AppsScriptConfig>({
    webAppUrl: '',
    deploymentLabel: 'E-Docs Apps Script Engine',
    enabled: false,
  });
  const [auditLog, setAuditLog] = useState<
    Array<{ id: string; actorEmail: string; action: string; detail: string; at: string }>
  >([]);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isAdmin = userRole === 'Admin';
  const trimmedUrl = config.webAppUrl.trim();
  const isDevUrl = trimmedUrl.endsWith('/dev');

  useEffect(() => {
    let active = true;
    fetch('/api/apps-script/config', {
      headers: { Authorization: `Bearer ${sessionToken}` },
    })
      .then((res) =>
        parseJsonSafe<{ config?: AppsScriptConfig; auditLog?: typeof auditLog }>(res)
      )
      .then((data) => {
        if (!active) return;
        if (data.config) setConfig(data.config);
        if (Array.isArray(data.auditLog)) setAuditLog(data.auditLog);
      })
      .catch(() => {
        // Ignore initial load error
      });
    return () => {
      active = false;
    };
  }, [sessionToken]);

  const persistConfig = async (cfg: AppsScriptConfig): Promise<AppsScriptConfig> => {
    const res = await fetch('/api/apps-script/config', {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${sessionToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(cfg),
    });
    const data = await parseJsonSafe<{ config?: AppsScriptConfig; error?: string }>(res);
    if (!res.ok) throw new Error(data.error || 'Gagal menyimpan konfigurasi Apps Script');
    if (data.config) {
      setConfig(data.config);
      return data.config;
    }
    return cfg;
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await persistConfig(config);
      setStatusMsg('Konfigurasi backend Apps Script berhasil disimpan.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan konfigurasi');
    } finally {
      setSaving(false);
    }
  };

  const handlePingAppsScript = async () => {
    setTesting(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      if (isAdmin && trimmedUrl) {
        await persistConfig({ ...config, webAppUrl: trimmedUrl, enabled: true });
      }
      const res = await fetch('/api/apps-script/proxy', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${sessionToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'search', query: '', category: 'Semua' }),
      });
      const data = await parseJsonSafe<{
        ok?: boolean;
        files?: DriveDocument[];
        error?: string;
        count?: number;
      }>(res);
      if (!res.ok || data.error || data.ok === false) {
        throw new Error(data.error || 'Gagal menghubungi endpoint Apps Script');
      }
      if (Array.isArray(data.files) && onAppsScriptFilesLoaded) {
        onAppsScriptFilesLoaded(data.files);
      }
      setStatusMsg(
        `Terhubung ke Apps Script Engine (${data.count ?? data.files?.length ?? 0} dokumen terindeks).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Uji koneksi Apps Script gagal');
    } finally {
      setTesting(false);
    }
  };

  const handleCopyCode = async () => {
    await navigator.clipboard.writeText(APPS_SCRIPT_CODE_GS);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadCode = () => {
    const blob = new Blob([APPS_SCRIPT_CODE_GS], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Code.gs';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Apps Script Connection Config */}
        <section className="lg:col-span-5 rounded-[22px] bg-white dark:bg-[#1C1C1E] border border-black/[0.07] dark:border-white/[0.09] p-6 space-y-4">
          <div>
            <h2 className="font-display font-bold text-lg">Konektor Backend Apps Script</h2>
            <p className="mt-1 text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
              Hubungkan URL Web App Google Apps Script Anda untuk menjalankan pencarian indeks Drive dan aksi backend melalui endpoint script.google.com.
            </p>
          </div>

          <form onSubmit={handleSaveConfig} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium mb-1 text-[#3A3A3C] dark:text-[#AEAEB2]">
                Label Deployment
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                value={config.deploymentLabel}
                onChange={(e) => setConfig({ ...config, deploymentLabel: e.target.value })}
                className="w-full h-10 px-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.08] dark:border-white/[0.1] text-sm disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1 text-[#3A3A3C] dark:text-[#AEAEB2]">
                URL Web App Apps Script (HTTPS /exec)
              </label>
              <input
                type="url"
                disabled={!isAdmin}
                value={config.webAppUrl}
                onChange={(e) => setConfig({ ...config, webAppUrl: e.target.value })}
                placeholder="https://script.google.com/macros/s/.../exec"
                className="w-full h-10 px-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.08] dark:border-white/[0.1] text-xs font-mono disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
              />
              {isDevUrl && (
                <p className="mt-1.5 text-[11px] text-[#FF9F0A] flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    URL berakhiran /dev selalu meminta login HTML Google. Gunakan URL deployment berakhiran /exec.
                  </span>
                </p>
              )}
            </div>

            <label className="flex items-center gap-2.5 text-xs font-medium cursor-pointer select-none">
              <input
                type="checkbox"
                disabled={!isAdmin}
                checked={config.enabled}
                onChange={(e) => setConfig({ ...config, enabled: e.target.checked })}
                className="w-4 h-4 rounded accent-[#007AFF]"
              />
              <span>Aktifkan sinkronisasi via Web App Apps Script</span>
            </label>

            {errorMsg && (
              <div className="px-3.5 py-2.5 rounded-xl bg-[#FF3B30]/10 border border-[#FF3B30]/25 text-xs text-[#D70015] dark:text-[#FF6961] leading-relaxed">
                {errorMsg}
              </div>
            )}

            {statusMsg && (
              <div className="px-3.5 py-2.5 rounded-xl bg-[#34C759]/12 border border-[#34C759]/25 text-xs text-[#248A3D] dark:text-[#30D158]">
                {statusMsg}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {isAdmin && (
                <button
                  type="submit"
                  disabled={saving}
                  className="h-10 px-4 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white font-display font-semibold text-xs inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Menyimpan...' : 'Simpan URL'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handlePingAppsScript}
                disabled={testing || !trimmedUrl}
                className="h-10 px-4 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5 text-[#34C759]" />
                <span>{testing ? 'Menguji...' : 'Uji & Tarik Indeks'}</span>
              </button>
            </div>
          </form>

          {/* Panduan Wajib Agar Tidak Muncul Error HTML <!doctype */}
          <div className="pt-4 border-t border-black/[0.06] dark:border-white/[0.08] space-y-1.5">
            <h3 className="text-xs font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
              Checklist Agar Tidak Error HTML (&lt;!doctype)
            </h3>
            <ol className="text-[11px] text-[#6E6E73] dark:text-[#98989D] space-y-1 list-decimal list-inside leading-relaxed">
              <li>
                Di editor Apps Script, jalankan fungsi <strong>testAuth</strong> sekali lalu klik <em>Allow</em> izin Google Drive.
              </li>
              <li>
                Pilih <strong>Deploy &gt; New deployment &gt; Web app</strong>, atur <em>Execute as</em> ke <strong>Me</strong> dan <em>Who has access</em> ke <strong>Anyone</strong>.
              </li>
              <li>
                Salin URL Web App yang berakhiran <strong>/exec</strong> (bukan /dev).
              </li>
            </ol>
          </div>

          {auditLog.length > 0 && (
            <div className="pt-4 border-t border-black/[0.06] dark:border-white/[0.08]">
              <h3 className="text-xs font-semibold text-[#6E6E73] dark:text-[#98989D] mb-2">
                Aktivitas Akses Terbaru
              </h3>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {auditLog.map((log) => (
                  <div
                    key={log.id}
                    className="text-[11px] text-[#3A3A3C] dark:text-[#AEAEB2] flex items-center justify-between gap-2"
                  >
                    <span className="truncate">
                      <strong>{log.action}</strong> · {log.detail}
                    </span>
                    <span className="font-mono tabular-nums text-[#8E8E93] shrink-0">
                      {new Date(log.at).toLocaleTimeString('id-ID', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Copyable Code.gs Script */}
        <section className="lg:col-span-7 rounded-[22px] bg-white dark:bg-[#1C1C1E] border border-black/[0.07] dark:border-white/[0.09] overflow-hidden">
          <div className="px-5 py-4 border-b border-black/[0.06] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Code2 className="w-4 h-4 text-[#007AFF]" />
              <div>
                <h2 className="font-display font-bold text-base">Script Backend (Code.gs)</h2>
                <p className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                  Siap deploy di Google Apps Script untuk indeks kata kunci, metadata, unggah, dan RBAC
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyCode}
                className="h-9 px-3 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#34C759]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Tersalin' : 'Salin Code.gs'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadCode}
                className="h-9 px-3 rounded-xl bg-[#007AFF]/10 text-[#007AFF] hover:bg-[#007AFF]/15 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh .gs</span>
              </button>
            </div>
          </div>

          <pre className="p-5 text-[11.5px] leading-relaxed font-mono overflow-x-auto max-h-[460px] bg-[#F9F9FB] dark:bg-[#141416] text-[#1C1C1E] dark:text-[#E5E5EA]">
            <code>{APPS_SCRIPT_CODE_GS}</code>
          </pre>
        </section>
      </div>
    </div>
  );
};

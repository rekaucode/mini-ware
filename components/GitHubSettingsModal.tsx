/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import {
  X,
  KeyRound,
  Eye,
  EyeOff,
  ShieldCheck,
  Trash2,
  RefreshCw,
  Database,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ExternalLink,
} from 'lucide-react';
import {
  getGitHubToken,
  saveGitHubToken,
  clearGitHubToken,
  getSnapshotCacheCount,
  clearSnapshotCache,
  getLastRateLimit,
  GitHubRateLimitInfo,
} from '../services/storageService';
import { fetchGitHubRateLimit } from '../services/githubService';

interface GitHubSettingsModalProps {
  onClose: () => void;
  onTokenChange: () => void;
}

const GitHubSettingsModal: React.FC<GitHubSettingsModalProps> = ({ onClose, onTokenChange }) => {
  const [tokenInput, setTokenInput] = useState('');
  const [persistLocal, setPersistLocal] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const [cacheCount, setCacheCount] = useState(0);
  const [rateLimit, setRateLimit] = useState<GitHubRateLimitInfo | null>(getLastRateLimit());
  const [checking, setChecking] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    const existing = getGitHubToken();
    setTokenInput(existing.token);
    setPersistLocal(existing.persist);
    setCacheCount(getSnapshotCacheCount());
  }, []);

  const handleSaveAndVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    saveGitHubToken(tokenInput, persistLocal);
    onTokenChange();
    setStatusMsg(null);
    setChecking(true);
    try {
      const info = await fetchGitHubRateLimit();
      setRateLimit(info);
      setStatusMsg({
        type: 'ok',
        text: tokenInput.trim()
          ? `Token aktif! Kuota tersisa ${info.remaining.toLocaleString('id-ID')}/${info.limit.toLocaleString('id-ID')} permintaan.`
          : `Mode publik aktif. Kuota tersisa ${info.remaining}/${info.limit} permintaan.`,
      });
    } catch (err: any) {
      setStatusMsg({
        type: 'err',
        text: err?.message || 'Gagal memverifikasi token GitHub.',
      });
    } finally {
      setChecking(false);
    }
  };

  const handleRemoveToken = () => {
    clearGitHubToken();
    setTokenInput('');
    onTokenChange();
    setStatusMsg({ type: 'ok', text: 'Token GitHub telah dihapus. Kembali ke mode publik.' });
  };

  const handleClearCache = () => {
    clearSnapshotCache();
    setCacheCount(0);
    setStatusMsg({ type: 'ok', text: 'Cache snapshot repositori berhasil dibersihkan.' });
  };

  const handleCheckQuota = async () => {
    setChecking(true);
    setStatusMsg(null);
    try {
      const info = await fetchGitHubRateLimit();
      setRateLimit(info);
      setStatusMsg({
        type: 'ok',
        text: `Status kuota diperbarui: ${info.remaining.toLocaleString('id-ID')}/${info.limit.toLocaleString('id-ID')} tersisa.`,
      });
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err?.message || 'Gagal memeriksa kuota.' });
    } finally {
      setChecking(false);
    }
  };

  const resetMinutes = rateLimit
    ? Math.max(0, Math.ceil((rateLimit.resetAt - Date.now()) / 60000))
    : null;

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-4 animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="glass-panel w-full max-w-lg rounded-3xl border border-white/15 overflow-hidden shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between bg-slate-900/50">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-300">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white font-sans">Pengaturan GitHub &amp; Cache</h3>
              <p className="text-[11px] font-mono text-slate-400">Repositori privat · Kuota 5.000/jam</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Tutup pengaturan"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {/* Rate limit card */}
          <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-4 flex items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                Status Kuota GitHub API
              </p>
              {rateLimit ? (
                <>
                  <p className="text-lg font-mono font-bold text-white">
                    {rateLimit.remaining.toLocaleString('id-ID')}{' '}
                    <span className="text-xs font-normal text-slate-400">
                      / {rateLimit.limit.toLocaleString('id-ID')} tersisa
                    </span>
                  </p>
                  <p className="text-[11px] font-mono text-slate-500">
                    Reset dalam ~{resetMinutes} menit
                  </p>
                </>
              ) : (
                <p className="text-xs font-mono text-slate-400">Belum diperiksa pada sesi ini.</p>
              )}
            </div>
            <button
              type="button"
              onClick={handleCheckQuota}
              disabled={checking}
              className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-mono text-slate-200 flex items-center gap-1.5 shrink-0 disabled:opacity-50"
            >
              {checking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              Cek Kuota
            </button>
          </div>

          {/* Token Form */}
          <form onSubmit={handleSaveAndVerify} className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label htmlFor="gh-token-input" className="text-xs font-mono text-cyan-300 uppercase tracking-wider">
                  Personal Access Token (Opsional)
                </label>
                <div className="flex items-center gap-3">
                  <a
                    href="https://github.com/settings/tokens/new?scopes=repo,workflow&description=Link2Ink%20Studio"
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] font-mono text-emerald-300 hover:text-emerald-200 inline-flex items-center gap-1 font-bold"
                  >
                    Token Cepat (repo+workflow) <ExternalLink className="w-3 h-3" />
                  </a>
                  <a
                    href="https://github.com/settings/tokens?type=beta"
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] font-mono text-slate-400 hover:text-cyan-300 inline-flex items-center gap-1"
                  >
                    Fine-grained <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
              <div className="relative">
                <input
                  id="gh-token-input"
                  type={showToken ? 'text' : 'password'}
                  value={tokenInput}
                  onChange={e => setTokenInput(e.target.value)}
                  placeholder="ghp_... atau github_pat_..."
                  autoComplete="off"
                  className="w-full bg-slate-950/70 border border-white/15 rounded-xl px-4 py-3 pr-11 text-sm font-mono text-white placeholder:text-slate-600 focus:ring-1 focus:ring-cyan-500/50 focus:border-cyan-500/50 outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowToken(s => !s)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-white"
                  aria-label={showToken ? 'Sembunyikan token' : 'Tampilkan token'}
                >
                  {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={persistLocal}
                  onChange={e => setPersistLocal(e.target.checked)}
                  className="rounded border-white/20 bg-slate-950 text-cyan-500 focus:ring-cyan-500/40"
                />
                Simpan token di browser ini (default: hanya sesi tab aktif)
              </label>
            </div>

            <div className="rounded-xl bg-emerald-500/[0.06] border border-emerald-500/20 p-3 flex items-start gap-2.5 text-xs text-emerald-200/90">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Untuk <strong>1-Klik Buat Repo, Push &amp; Build APK</strong>, pakai tombol <strong>Token Cepat</strong> di atas (otomatis centang <span className="font-mono">repo</span> &amp; <span className="font-mono">workflow</span>). Jika pakai Fine-grained PAT, aktifkan <span className="font-mono">Administration</span>, <span className="font-mono">Contents</span>, dan <span className="font-mono">Workflows</span> (Read &amp; write).
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={checking}
                className="flex-1 py-2.5 px-4 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-100 text-xs font-mono font-bold uppercase tracking-wider flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {checking && <Loader2 className="w-4 h-4 animate-spin" />}
                Simpan &amp; Verifikasi
              </button>
              {tokenInput && (
                <button
                  type="button"
                  onClick={handleRemoveToken}
                  className="py-2.5 px-4 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-300 text-xs font-mono flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Hapus Token
                </button>
              )}
            </div>
          </form>

          {/* Snapshot Cache */}
          <div className="pt-4 border-t border-white/10 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Database className="w-4 h-4 text-violet-400" />
              <div>
                <p className="text-xs font-mono text-white font-semibold">
                  Cache Snapshot Repo ({cacheCount} aktif)
                </p>
                <p className="text-[11px] text-slate-400">
                  Berlaku 30 menit agar hemat kuota GitHub API.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClearCache}
              disabled={cacheCount === 0}
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-mono text-slate-300 hover:text-white disabled:opacity-40"
            >
              Bersihkan
            </button>
          </div>

          {statusMsg && (
            <div
              className={`rounded-xl p-3 text-xs font-mono flex items-start gap-2 border ${
                statusMsg.type === 'ok'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                  : 'bg-red-500/10 border-red-500/30 text-red-300'
              }`}
            >
              {statusMsg.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{statusMsg.text}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default GitHubSettingsModal;

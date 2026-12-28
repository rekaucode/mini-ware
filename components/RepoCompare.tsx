/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import {
  parseRepoInput,
  fetchRepoSnapshot,
  computeComparisonDiff,
  computeMergedBlueprint,
} from '../services/githubService';
import { compareRepositoriesWithAI, generateMergedSkillBlueprint } from '../services/geminiService';
import {
  RepoSnapshot,
  ComparisonDiffData,
  AIComparisonInsight,
  AIMergeBlueprint,
  ComparisonHistoryItem,
} from '../types';
import { LoadingState } from './LoadingState';
import CompareOverviewTab from './compare/CompareOverviewTab';
import CompareDependenciesTab from './compare/CompareDependenciesTab';
import CompareLayoutTab from './compare/CompareLayoutTab';
import CompareMergeTab from './compare/CompareMergeTab';
import {
  GitCompareArrows,
  ArrowLeftRight,
  AlertCircle,
  Loader2,
  Star,
  GitFork,
  ExternalLink,
  Layers,
  Package,
  FolderTree,
  Combine,
  Download,
  FileText,
  Clock,
  Sparkles,
  Scale,
  Trash2,
  RefreshCw,
  KeyRound,
} from 'lucide-react';

interface RepoCompareProps {
  history: ComparisonHistoryItem[];
  onAddToHistory: (item: ComparisonHistoryItem) => void;
  onUpdateHistory: (id: string, patch: Partial<ComparisonHistoryItem>) => void;
  onDeleteHistory: (id: string) => void;
  onClearHistory: () => void;
  onOpenGitHubSettings: () => void;
  hasGitHubToken: boolean;
}

type CompareTab = 'overview' | 'dependencies' | 'layout' | 'merge';

const PRESETS = [
  { label: 'Express vs Fastify', a: 'expressjs/express', b: 'fastify/fastify' },
  { label: 'Vite vs Webpack', a: 'vitejs/vite', b: 'webpack/webpack' },
  { label: 'Flask vs FastAPI', a: 'pallets/flask', b: 'fastapi/fastapi' },
];

const formatCount = (n: number): string => {
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(n);
};

const RepoHeaderCard: React.FC<{
  snapshot: RepoSnapshot;
  badge: string;
  accent: 'violet' | 'cyan';
}> = ({ snapshot, badge, accent }) => {
  const { metadata } = snapshot;
  const borderColor = accent === 'violet' ? 'border-violet-500/30' : 'border-cyan-500/30';
  const badgeStyle =
    accent === 'violet'
      ? 'bg-violet-500/20 text-violet-300 border-violet-500/30'
      : 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30';
  const accentHover = accent === 'violet' ? 'hover:text-violet-300' : 'hover:text-cyan-300';

  return (
    <div className={`glass-panel rounded-2xl p-5 border ${borderColor} space-y-3`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase font-bold border ${badgeStyle}`}>
              {badge}
            </span>
            <span className="text-[11px] font-mono text-slate-400">
              branch: {metadata.defaultBranch}
            </span>
          </div>
          <a
            href={metadata.htmlUrl}
            target="_blank"
            rel="noreferrer"
            className={`mt-2 inline-flex items-center gap-1.5 text-lg font-bold font-mono text-white ${accentHover} transition-colors break-all`}
          >
            {metadata.fullName}
            <ExternalLink className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          </a>
        </div>
        {metadata.language && (
          <span className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-[11px] font-mono text-slate-200 shrink-0">
            {metadata.language}
          </span>
        )}
      </div>

      {metadata.description && (
        <p className="text-xs md:text-sm text-slate-400 line-clamp-2 leading-relaxed">
          {metadata.description}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-2 border-t border-white/5 text-[11px] font-mono text-slate-300">
        <span className="inline-flex items-center gap-1">
          <Star className="w-3.5 h-3.5 text-amber-400" /> {formatCount(metadata.stars)}
        </span>
        <span className="inline-flex items-center gap-1">
          <GitFork className="w-3.5 h-3.5 text-slate-400" /> {formatCount(metadata.forks)}
        </span>
        <span className="inline-flex items-center gap-1 text-slate-400">
          <Scale className="w-3.5 h-3.5" /> {metadata.license || 'Tanpa Lisensi'}
        </span>
        <span className="text-slate-400">
          {snapshot.dependencies.length} dep · {snapshot.modules.length} modul
        </span>
      </div>
    </div>
  );
};

function buildMarkdownReport(
  a: RepoSnapshot,
  b: RepoSnapshot,
  diff: ComparisonDiffData,
  ai: AIComparisonInsight | null
): string {
  const lines: string[] = [
    `# Perbandingan Repositori: ${a.metadata.fullName} vs ${b.metadata.fullName}`,
    '',
    `Dibuat pada ${new Date().toISOString()}`,
    '',
  ];
  if (ai) {
    lines.push('## Ringkasan Eksekutif', '', ai.executiveSummary, '');
    if (ai.recommendation) {
      lines.push('## Rekomendasi', '', ai.recommendation, '');
    }
    if (ai.stackComparison.length > 0) {
      lines.push('## Matriks Perbandingan Stack', '');
      lines.push(`| Dimensi | ${a.metadata.repo} | ${b.metadata.repo} | Kesimpulan |`);
      lines.push('| --- | --- | --- | --- |');
      ai.stackComparison.forEach(r => {
        lines.push(`| ${r.category} | ${r.repoA} | ${r.repoB} | ${r.verdict} |`);
      });
      lines.push('');
    }
  }
  lines.push(
    '## Metrik',
    '',
    `- **Bintang**: ${a.metadata.stars} vs ${b.metadata.stars}`,
    `- **File Kode**: ${a.totalFilteredFiles} vs ${b.totalFilteredFiles}`,
    `- **Dependensi**: ${a.dependencies.length} vs ${b.dependencies.length} (${diff.sharedDeps.length} bersama, ${diff.versionDiffCount} beda versi)`,
    `- **Modul Utama**: ${a.modules.length} vs ${b.modules.length} (${diff.sharedModules.length} bersama)`,
    '',
    '## Dependensi Bersama dengan Perbedaan Versi',
    ''
  );
  const drifts = diff.sharedDeps.filter(d => !d.sameVersion);
  if (drifts.length === 0) {
    lines.push('Tidak ditemukan perbedaan versi.');
  } else {
    drifts.forEach(d => lines.push(`- \`${d.name}\`: ${d.versionA} vs ${d.versionB}`));
  }
  lines.push('', '## Ringkasan Tata Letak Modul', '');
  lines.push(`- **Folder bersama**: ${diff.sharedModules.map(m => m.name).join(', ') || 'Tidak ada'}`);
  lines.push(`- **Hanya di ${a.metadata.repo}**: ${diff.onlyAModules.map(m => m.name).join(', ') || 'Tidak ada'}`);
  lines.push(`- **Hanya di ${b.metadata.repo}**: ${diff.onlyBModules.map(m => m.name).join(', ') || 'Tidak ada'}`);
  return lines.join('\n');
}

function downloadFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const RepoCompare: React.FC<RepoCompareProps> = ({
  history,
  onAddToHistory,
  onUpdateHistory,
  onDeleteHistory,
  onClearHistory,
  onOpenGitHubSettings,
  hasGitHubToken,
}) => {
  const [inputA, setInputA] = useState('');
  const [inputB, setInputB] = useState('');
  const [includeAI, setIncludeAI] = useState(true);
  const [forceRefresh, setForceRefresh] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingStage, setLoadingStage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [currentHistoryId, setCurrentHistoryId] = useState<string | null>(null);
  const [snapshotA, setSnapshotA] = useState<RepoSnapshot | null>(null);
  const [snapshotB, setSnapshotB] = useState<RepoSnapshot | null>(null);
  const [diff, setDiff] = useState<ComparisonDiffData | null>(null);
  const [aiInsight, setAiInsight] = useState<AIComparisonInsight | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiMerge, setAiMerge] = useState<AIMergeBlueprint | null>(null);
  const [aiMergeLoading, setAiMergeLoading] = useState(false);
  const [aiMergeError, setAiMergeError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<CompareTab>('overview');

  const mergedBlueprint = useMemo(() => {
    if (!snapshotA || !snapshotB || !diff) return null;
    return computeMergedBlueprint(snapshotA, snapshotB, diff);
  }, [snapshotA, snapshotB, diff]);

  const runAIAnalysis = async (
    sA: RepoSnapshot,
    sB: RepoSnapshot,
    computedDiff: ComparisonDiffData,
    historyId?: string | null
  ): Promise<AIComparisonInsight | null> => {
    setAiLoading(true);
    setAiError(null);
    try {
      const insight = await compareRepositoriesWithAI(sA, sB, computedDiff);
      setAiInsight(insight);
      if (historyId) {
        onUpdateHistory(historyId, { aiInsight: insight });
      }
      return insight;
    } catch (err: any) {
      setAiError(err?.message || 'Gagal membuat ringkasan perbandingan AI.');
      return null;
    } finally {
      setAiLoading(false);
    }
  };

  const runMergeAI = async (
    sA: RepoSnapshot,
    sB: RepoSnapshot,
    computedDiff: ComparisonDiffData
  ) => {
    const mergedData = computeMergedBlueprint(sA, sB, computedDiff);
    setAiMergeLoading(true);
    setAiMergeError(null);
    try {
      const result = await generateMergedSkillBlueprint(sA, sB, computedDiff, mergedData, 'Indonesian');
      setAiMerge(result);
      if (currentHistoryId) {
        onUpdateHistory(currentHistoryId, { aiMerge: result });
      }
    } catch (err: any) {
      setAiMergeError(err?.message || 'Gagal membuat cetak biru penggabungan AI.');
    } finally {
      setAiMergeLoading(false);
    }
  };

  const handleCompare = async (e?: React.FormEvent, overrideA?: string, overrideB?: string) => {
    if (e) e.preventDefault();
    setError(null);
    setAiError(null);

    const rawA = overrideA ?? inputA;
    const rawB = overrideB ?? inputB;

    const parsedA = parseRepoInput(rawA);
    const parsedB = parseRepoInput(rawB);

    if (!parsedA) {
      setError('Repositori A tidak valid. Gunakan URL GitHub atau format "owner/repo".');
      return;
    }
    if (!parsedB) {
      setError('Repositori B tidak valid. Gunakan URL GitHub atau format "owner/repo".');
      return;
    }
    if (
      parsedA.owner.toLowerCase() === parsedB.owner.toLowerCase() &&
      parsedA.repo.toLowerCase() === parsedB.repo.toLowerCase()
    ) {
      setError('Masukkan dua repositori GitHub yang berbeda untuk dibandingkan.');
      return;
    }

    setLoading(true);
    setSnapshotA(null);
    setSnapshotB(null);
    setDiff(null);
    setAiInsight(null);
    setAiMerge(null);
    setAiMergeError(null);
    setCurrentHistoryId(null);
    setActiveTab('overview');

    try {
      setLoadingStage('MENGAMBIL DATA KEDUA REPOSITORI');
      const [resA, resB] = await Promise.all([
        fetchRepoSnapshot(parsedA.owner, parsedA.repo, { forceRefresh }),
        fetchRepoSnapshot(parsedB.owner, parsedB.repo, { forceRefresh }),
      ]);

      setLoadingStage('MENGHITUNG PERBEDAAN & STRUKTUR');
      const computedDiff = computeComparisonDiff(resA, resB);
      const newId = `${Date.now()}`;

      setSnapshotA(resA);
      setSnapshotB(resB);
      setDiff(computedDiff);
      setCurrentHistoryId(newId);
      setLoading(false);

      // Simpan langsung ke riwayat permanen agar hasil deterministik selalu tersimpan
      onAddToHistory({
        id: newId,
        repoAName: resA.metadata.fullName,
        repoBName: resB.metadata.fullName,
        snapshotA: resA,
        snapshotB: resB,
        diff: computedDiff,
        aiInsight: null,
        aiMerge: null,
        date: new Date(),
      });

      if (includeAI) {
        await runAIAnalysis(resA, resB, computedDiff, newId);
      }
    } catch (err: any) {
      setError(err?.message || 'Gagal membandingkan repositori. Periksa kedua tautan lalu coba lagi.');
      setLoading(false);
    } finally {
      setLoadingStage('');
    }
  };

  const handleSwap = () => {
    setInputA(inputB);
    setInputB(inputA);
    if (snapshotA && snapshotB) {
      const nextA = snapshotB;
      const nextB = snapshotA;
      const nextDiff = computeComparisonDiff(nextA, nextB);
      setSnapshotA(nextA);
      setSnapshotB(nextB);
      setDiff(nextDiff);
      setAiInsight(null);
      setAiError(null);
      setAiMerge(null);
      setAiMergeError(null);
      setCurrentHistoryId(null);
    }
  };

  const handlePreset = (a: string, b: string) => {
    setInputA(a);
    setInputB(b);
    handleCompare(undefined, a, b);
  };

  const loadFromHistory = (item: ComparisonHistoryItem) => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setInputA(item.repoAName);
    setInputB(item.repoBName);
    setSnapshotA(item.snapshotA);
    setSnapshotB(item.snapshotB);
    setDiff(item.diff);
    setAiInsight(item.aiInsight);
    setAiMerge(item.aiMerge || null);
    setCurrentHistoryId(item.id);
    setAiError(null);
    setAiMergeError(null);
    setError(null);
    setActiveTab('overview');
  };

  const handleExportJson = () => {
    if (!snapshotA || !snapshotB || !diff) return;
    const payload = {
      generatedAt: new Date().toISOString(),
      repoA: snapshotA.metadata,
      repoB: snapshotB.metadata,
      diff,
      aiInsight,
      aiMerge,
    };
    downloadFile(
      `${snapshotA.metadata.repo}-vs-${snapshotB.metadata.repo}.json`,
      JSON.stringify(payload, null, 2),
      'application/json'
    );
  };

  const handleExportMarkdown = () => {
    if (!snapshotA || !snapshotB || !diff) return;
    const md = buildMarkdownReport(snapshotA, snapshotB, diff, aiInsight);
    downloadFile(
      `${snapshotA.metadata.repo}-vs-${snapshotB.metadata.repo}.md`,
      md,
      'text/markdown'
    );
  };

  return (
    <div className="max-w-7xl mx-auto space-y-8 mb-20">
      {/* Hero */}
      <div className="text-center max-w-3xl mx-auto space-y-4">
        <h2 className="text-4xl md:text-6xl font-extrabold tracking-tight text-transparent bg-clip-text bg-gradient-to-b from-white via-slate-200 to-slate-500 font-sans leading-tight">
          Bandingkan &amp; <span className="text-cyan-400">Gabungkan</span>.
        </h2>
        <p className="text-slate-400 text-base md:text-lg font-light tracking-wide">
          Analisis dua repositori GitHub secara berdampingan dan padukan seluruh skill-nya tanpa kehilangan satu fitur pun.
        </p>
      </div>

      {/* Form Dual URL */}
      <form
        onSubmit={handleCompare}
        className="glass-panel rounded-2xl p-4 md:p-5 space-y-4 max-w-4xl mx-auto"
      >
        <div className="grid grid-cols-1 md:grid-cols-11 gap-3 items-center">
          <div className="md:col-span-5">
            <label
              htmlFor="compare-repo-a"
              className="block text-[10px] font-mono uppercase tracking-wider text-violet-300 mb-1.5"
            >
              Repositori A (URL atau owner/repo)
            </label>
            <input
              id="compare-repo-a"
              type="text"
              value={inputA}
              onChange={e => setInputA(e.target.value)}
              placeholder="https://github.com/expressjs/express"
              className="w-full bg-slate-950/70 border border-violet-500/30 rounded-xl px-4 py-2.5 text-sm font-mono text-white placeholder:text-slate-600 focus:ring-1 focus:ring-violet-500/60 focus:border-violet-500/60 outline-none"
            />
          </div>

          <div className="md:col-span-1 flex justify-center md:pt-5">
            <button
              type="button"
              onClick={handleSwap}
              title="Tukar posisi Repositori A dan B"
              aria-label="Tukar posisi Repositori A dan B"
              className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white transition-all"
            >
              <ArrowLeftRight className="w-4 h-4" />
            </button>
          </div>

          <div className="md:col-span-5">
            <label
              htmlFor="compare-repo-b"
              className="block text-[10px] font-mono uppercase tracking-wider text-cyan-300 mb-1.5"
            >
              Repositori B (URL atau owner/repo)
            </label>
            <input
              id="compare-repo-b"
              type="text"
              value={inputB}
              onChange={e => setInputB(e.target.value)}
              placeholder="https://github.com/fastify/fastify"
              className="w-full bg-slate-950/70 border border-cyan-500/30 rounded-xl px-4 py-2.5 text-sm font-mono text-white placeholder:text-slate-600 focus:ring-1 focus:ring-cyan-500/60 focus:border-cyan-500/60 outline-none"
            />
          </div>
        </div>

        {/* Kontrol Bawah */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 mr-1">
              Contoh:
            </span>
            {PRESETS.map(p => (
              <button
                key={p.label}
                type="button"
                disabled={loading}
                onClick={() => handlePreset(p.a, p.b)}
                className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 transition-colors disabled:opacity-50"
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-mono text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={forceRefresh}
                onChange={e => setForceRefresh(e.target.checked)}
                className="rounded border-white/20 bg-slate-950 text-cyan-500 focus:ring-cyan-500/40"
              />
              <RefreshCw className="w-3.5 h-3.5 text-slate-400" />
              Muat Ulang
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-mono text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeAI}
                onChange={e => setIncludeAI(e.target.checked)}
                className="rounded border-white/20 bg-slate-950 text-cyan-500 focus:ring-cyan-500/40"
              />
              <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
              Ringkasan AI
            </label>
            <button
              type="submit"
              disabled={loading || !inputA.trim() || !inputB.trim()}
              className="px-5 py-2.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-100 border border-cyan-500/40 font-mono text-xs font-bold uppercase tracking-wider transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <GitCompareArrows className="w-4 h-4" />
              )}
              BANDINGKAN
            </button>
          </div>
        </div>
      </form>

      {/* Petunjuk Token GitHub */}
      {!hasGitHubToken && (
        <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-slate-900/50 border border-white/10 text-xs font-mono text-slate-400">
          <span>
            Mode publik aktif (batas 60 req/jam). Ingin membandingkan <span className="text-slate-200">repo privat</span> atau kuota lebih besar?
          </span>
          <button
            type="button"
            onClick={onOpenGitHubSettings}
            className="text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1.5 font-bold"
          >
            <KeyRound className="w-3.5 h-3.5" /> Atur Token GitHub
          </button>
        </div>
      )}

      {/* Pesan Error */}
      {error && (
        <div className="max-w-3xl mx-auto p-4 glass-panel border border-red-500/30 rounded-xl flex flex-wrap items-center justify-between gap-3 text-red-400 animate-in fade-in font-mono text-sm">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <AlertCircle className="w-5 h-5 shrink-0 text-red-500" />
            <p>{error}</p>
          </div>
          {(error.toLowerCase().includes('token') || error.toLowerCase().includes('rate limit') || error.toLowerCase().includes('privat')) && (
            <button
              type="button"
              onClick={onOpenGitHubSettings}
              className="px-3 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-200 text-xs font-bold shrink-0"
            >
              Atur Token
            </button>
          )}
        </div>
      )}

      {/* Loading */}
      {loading && <LoadingState message={loadingStage} type="compare" />}

      {/* Hasil */}
      {snapshotA && snapshotB && diff && !loading && (
        <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <RepoHeaderCard snapshot={snapshotA} badge="Repositori A" accent="violet" />
            <RepoHeaderCard snapshot={snapshotB} badge="Repositori B" accent="cyan" />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="glass-panel p-1 rounded-xl inline-flex flex-wrap gap-1">
              {([
                { id: 'overview', label: 'Ringkasan & Stack', icon: Layers },
                { id: 'dependencies', label: 'Dependensi', icon: Package },
                { id: 'layout', label: 'Tata Letak Modul', icon: FolderTree },
                { id: 'merge', label: 'Gabungkan Skill', icon: Combine },
              ] as { id: CompareTab; label: string; icon: React.ElementType }[]).map(tab => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                const isMerge = tab.id === 'merge';
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-mono transition-all ${
                      active
                        ? isMerge
                          ? 'bg-emerald-500/20 text-emerald-100 border border-emerald-500/40'
                          : 'bg-cyan-500/20 text-cyan-100 border border-cyan-500/30'
                        : isMerge
                          ? 'text-emerald-300/90 hover:text-emerald-100 border border-emerald-500/20 bg-emerald-500/5 hover:bg-emerald-500/15'
                          : 'text-slate-400 hover:text-white border border-transparent hover:bg-white/5'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportMarkdown}
                className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-mono text-slate-300 hover:text-white flex items-center gap-1.5 transition-colors"
              >
                <FileText className="w-3.5 h-3.5" /> Ekspor MD
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-mono text-slate-300 hover:text-white flex items-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5" /> Ekspor JSON
              </button>
            </div>
          </div>

          {activeTab === 'overview' && (
            <CompareOverviewTab
              snapshotA={snapshotA}
              snapshotB={snapshotB}
              diff={diff}
              aiInsight={aiInsight}
              aiError={aiError}
              aiLoading={aiLoading}
              onRetryAI={() => runAIAnalysis(snapshotA, snapshotB, diff, currentHistoryId)}
            />
          )}
          {activeTab === 'dependencies' && (
            <CompareDependenciesTab
              snapshotA={snapshotA}
              snapshotB={snapshotB}
              diff={diff}
              aiInsight={aiInsight}
            />
          )}
          {activeTab === 'layout' && (
            <CompareLayoutTab
              snapshotA={snapshotA}
              snapshotB={snapshotB}
              diff={diff}
              aiInsight={aiInsight}
            />
          )}
          {activeTab === 'merge' && mergedBlueprint && (
            <CompareMergeTab
              snapshotA={snapshotA}
              snapshotB={snapshotB}
              diff={diff}
              merged={mergedBlueprint}
              aiMerge={aiMerge}
              aiMergeLoading={aiMergeLoading}
              aiMergeError={aiMergeError}
              onGenerateMergeAI={() => runMergeAI(snapshotA, snapshotB, diff)}
              hasGitHubToken={hasGitHubToken}
              onOpenGitHubSettings={onOpenGitHubSettings}
            />
          )}
        </div>
      )}

      {/* Riwayat Permanen */}
      {history.length > 0 && (
        <div className="pt-10 border-t border-white/5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-slate-400">
              <Clock className="w-4 h-4" />
              <h3 className="text-xs font-mono uppercase tracking-wider">
                Riwayat Perbandingan ({history.length})
              </h3>
            </div>
            <button
              type="button"
              onClick={onClearHistory}
              className="text-[11px] font-mono text-slate-500 hover:text-red-300 inline-flex items-center gap-1 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" /> Hapus Semua
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {history.map(item => (
              <div
                key={item.id}
                className="glass-panel rounded-xl p-4 border border-white/5 hover:border-cyan-500/40 transition-all group flex items-start justify-between gap-2"
              >
                <button
                  type="button"
                  onClick={() => loadFromHistory(item)}
                  className="text-left flex-1 min-w-0"
                >
                  <div className="flex items-center gap-2 text-xs font-mono font-bold text-white">
                    <span className="text-violet-300 truncate">{item.snapshotA.metadata.repo}</span>
                    <span className="text-slate-500">vs</span>
                    <span className="text-cyan-300 truncate">{item.snapshotB.metadata.repo}</span>
                  </div>
                  <p className="text-[11px] font-mono text-slate-500 mt-1.5">
                    {item.diff.sharedDeps.length} dep bersama · {item.diff.sharedModules.length} modul sama
                  </p>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {item.aiInsight && (
                      <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/20">
                        Cache AI
                      </span>
                    )}
                    {item.aiMerge && (
                      <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                        Cache Merge
                      </span>
                    )}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteHistory(item.id)}
                  title="Hapus riwayat ini"
                  aria-label="Hapus riwayat ini"
                  className="p-2 rounded-lg text-slate-600 hover:text-red-400 hover:bg-red-500/10 transition-colors shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default RepoCompare;

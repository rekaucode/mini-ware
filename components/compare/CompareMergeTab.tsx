/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  RepoSnapshot,
  ComparisonDiffData,
  MergedBlueprintData,
  AIMergeBlueprint,
} from '../../types';
import {
  DependencyOverride,
  applyDependencyOverrides,
  buildManifestArtifacts,
  buildMergeReportMarkdown,
  buildUnifiedReadme,
  generateBashMergeScript,
  generatePowerShellMergeScript,
  generateMergeAndBuildApkWorkflow,
} from '../../services/mergeScriptService';
import {
  StarterFileInput,
  WorkflowRunInfo,
  createGitHubRepository,
  fetchLatestWorkflowRun,
  normalizeTargetRepoUrl,
  sanitizeRepoSlug,
  uploadStarterFilesToRepo,
} from '../../services/githubService';
import CompareMergeAdvanced from './CompareMergeAdvanced';
import {
  Rocket,
  Lock,
  Globe,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  KeyRound,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  RefreshCw,
  Settings2,
} from 'lucide-react';

interface CompareMergeTabProps {
  snapshotA: RepoSnapshot;
  snapshotB: RepoSnapshot;
  diff: ComparisonDiffData;
  merged: MergedBlueprintData;
  aiMerge: AIMergeBlueprint | null;
  aiMergeLoading: boolean;
  aiMergeError: string | null;
  onGenerateMergeAI: () => void;
  hasGitHubToken: boolean;
  onOpenGitHubSettings: () => void;
}

type RunPhase = 'idle' | 'creating' | 'uploading' | 'starting' | 'done' | 'error';

interface LaunchResult {
  owner: string;
  repo: string;
  htmlUrl: string;
  actionsUrl: string;
  isPrivate: boolean;
}

function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function buildDefaultSlug(a: RepoSnapshot, b: RepoSnapshot): string {
  const sA = a.metadata.repo.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 18) || 'repo-a';
  const sB = b.metadata.repo.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 18) || 'repo-b';
  return sanitizeRepoSlug(`${sA}-${sB}-unified`);
}

function buildMergeMarkdown(
  a: RepoSnapshot,
  b: RepoSnapshot,
  merged: MergedBlueprintData,
  manifests: MergedBlueprintData['manifests'],
  ai: AIMergeBlueprint | null
): string {
  const lines: string[] = [
    `# ${ai?.unifiedTitle || `${a.metadata.repo} + ${b.metadata.repo} Terpadu`}`,
    '',
    `> Penggabungan Lossless (100%): **${a.metadata.fullName}** + **${b.metadata.fullName}**`,
    `- Dependensi A: ${merged.retentionStats.depsAPreserved}/${merged.retentionStats.depsATotal}`,
    `- Dependensi B: ${merged.retentionStats.depsBPreserved}/${merged.retentionStats.depsBTotal}`,
    `- Modul: ${merged.retentionStats.modulesAPreserved}A + ${merged.retentionStats.modulesBPreserved}B`,
    '',
  ];
  if (ai) {
    lines.push('## Visi Sistem', '', ai.visionStatement, '', '## Strategi Arsitektur', '', ai.architectureStrategy, '');
  }
  lines.push('## Struktur Folder', '');
  merged.mergedModules.forEach(m => lines.push(`- \`${m.targetPath}\` [${m.origin}] — ${m.collisionStrategy}`));
  lines.push('');
  manifests.forEach(man => lines.push(`### \`${man.filename}\``, '', '```' + man.language, man.content, '```', ''));
  return lines.join('\n');
}

function formatRunStatus(run: WorkflowRunInfo | null): { label: string; tone: string } {
  if (!run) return { label: 'Menyiapkan runner GitHub Actions...', tone: 'text-cyan-300' };
  if (run.status === 'queued') return { label: 'Antri di GitHub Actions...', tone: 'text-amber-300' };
  if (run.status === 'in_progress') return { label: 'Sedang menggabungkan & build APK...', tone: 'text-cyan-300' };
  if (run.status === 'completed') {
    if (run.conclusion === 'success') return { label: 'Selesai! APK siap diunduh di Artifacts', tone: 'text-emerald-300' };
    if (run.conclusion === 'failure') return { label: 'Build gagal — cek log di GitHub Actions', tone: 'text-red-300' };
    return { label: `Selesai (${run.conclusion || 'cek log'})`, tone: 'text-amber-300' };
  }
  return { label: run.status, tone: 'text-slate-300' };
}

const CompareMergeTab: React.FC<CompareMergeTabProps> = ({
  snapshotA,
  snapshotB,
  diff,
  merged,
  aiMerge,
  aiMergeLoading,
  aiMergeError,
  onGenerateMergeAI,
  hasGitHubToken,
  onOpenGitHubSettings,
}) => {
  const pairKey = `${snapshotA.metadata.fullName}::${snapshotB.metadata.fullName}`;

  const [repoName, setRepoName] = useState(() => buildDefaultSlug(snapshotA, snapshotB));
  const [isPrivate, setIsPrivate] = useState(true);
  const [existingRepoUrl, setExistingRepoUrl] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [overrides, setOverrides] = useState<Record<string, DependencyOverride>>({});

  const [phase, setPhase] = useState<RunPhase>('idle');
  const [stepText, setStepText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [launchResult, setLaunchResult] = useState<LaunchResult | null>(null);
  const [workflowRun, setWorkflowRun] = useState<WorkflowRunInfo | null>(null);
  const [polling, setPolling] = useState(false);

  const pollTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setRepoName(buildDefaultSlug(snapshotA, snapshotB));
    setExistingRepoUrl('');
    setOverrides({});
    setPhase('idle');
    setStepText('');
    setErrorMsg(null);
    setLaunchResult(null);
    setWorkflowRun(null);
    setPolling(false);
    if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
  }, [pairKey, snapshotA, snapshotB]);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
    };
  }, []);

  // Auto-poll GitHub Actions run status while queued / in_progress
  useEffect(() => {
    if (!launchResult || !hasGitHubToken) return;
    if (workflowRun?.status === 'completed') return;

    let cancelled = false;
    const tick = async () => {
      setPolling(true);
      const run = await fetchLatestWorkflowRun(launchResult.owner, launchResult.repo);
      if (!cancelled && run) {
        setWorkflowRun(run);
        if (run.status === 'completed' && pollTimerRef.current) {
          window.clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
      }
      if (!cancelled) setPolling(false);
    };

    const initTimeout = window.setTimeout(tick, 2500);
    pollTimerRef.current = window.setInterval(tick, 8000);
    return () => {
      cancelled = true;
      window.clearTimeout(initTimeout);
      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
    };
  }, [launchResult, hasGitHubToken, workflowRun?.status]);

  const sharedLookup = useMemo(() => {
    const map = new Map<string, { versionA: string; versionB: string }>();
    diff.sharedDeps.forEach(s => map.set(s.name.toLowerCase(), { versionA: s.versionA, versionB: s.versionB }));
    return map;
  }, [diff.sharedDeps]);

  const resolvedDeps = useMemo(
    () => applyDependencyOverrides(merged.mergedDeps, overrides, sharedLookup),
    [merged.mergedDeps, overrides, sharedLookup]
  );

  const liveManifests = useMemo(
    () => buildManifestArtifacts(snapshotA, snapshotB, resolvedDeps, merged.isPolyglot),
    [snapshotA, snapshotB, resolvedDeps, merged.isPolyglot]
  );

  const normalizedExisting = useMemo(
    () => (existingRepoUrl.trim() ? normalizeTargetRepoUrl(existingRepoUrl) : null),
    [existingRepoUrl]
  );

  const workflowYaml = useMemo(
    () => generateMergeAndBuildApkWorkflow(snapshotA, snapshotB, merged, liveManifests.length > 0),
    [snapshotA, snapshotB, merged, liveManifests.length]
  );

  const bashScript = useMemo(
    () =>
      generateBashMergeScript(
        snapshotA,
        snapshotB,
        merged,
        liveManifests,
        aiMerge,
        normalizedExisting?.cloneUrl || launchResult?.htmlUrl
      ),
    [snapshotA, snapshotB, merged, liveManifests, aiMerge, normalizedExisting?.cloneUrl, launchResult?.htmlUrl]
  );

  const psScript = useMemo(
    () =>
      generatePowerShellMergeScript(
        snapshotA,
        snapshotB,
        merged,
        liveManifests,
        aiMerge,
        normalizedExisting?.cloneUrl || launchResult?.htmlUrl
      ),
    [snapshotA, snapshotB, merged, liveManifests, aiMerge, normalizedExisting?.cloneUrl, launchResult?.htmlUrl]
  );

  const conflictDeps = useMemo(() => diff.sharedDeps.filter(s => !s.sameVersion), [diff.sharedDeps]);
  const hasPrivateSource = Boolean(snapshotA.metadata.isPrivate || snapshotB.metadata.isPrivate);

  const handleOneClickLaunch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasGitHubToken) {
      onOpenGitHubSettings();
      return;
    }

    setErrorMsg(null);
    setLaunchResult(null);
    setWorkflowRun(null);

    try {
      let targetOwner: string;
      let targetRepo: string;
      let targetHtmlUrl: string;
      let targetBranch = 'main';
      let targetPrivate = isPrivate;

      // 1. Gunakan repo yang ditempel di Opsi Lanjutan, atau buat repo baru otomatis
      if (normalizedExisting) {
        targetOwner = normalizedExisting.owner;
        targetRepo = normalizedExisting.repo;
        targetHtmlUrl = normalizedExisting.htmlUrl;
        setPhase('uploading');
        setStepText(`Menyiapkan push ke ${targetOwner}/${targetRepo}...`);
      } else {
        if (!repoName.trim()) {
          throw new Error('Isi nama repositori baru terlebih dahulu.');
        }
        setPhase('creating');
        setStepText(`1/3 Membuat repositori baru "${sanitizeRepoSlug(repoName)}"...`);
        const created = await createGitHubRepository({
          name: repoName,
          description: `Gabungan lossless 100% dari ${snapshotA.metadata.fullName} dan ${snapshotB.metadata.fullName}`,
          isPrivate,
        });
        targetOwner = created.owner;
        targetRepo = created.repo;
        targetHtmlUrl = created.htmlUrl;
        targetBranch = created.defaultBranch || 'main';
        targetPrivate = created.isPrivate;
      }

      // 2. Push manifest gabungan, README, laporan, & workflow build APK (workflow ditaruh TERAKHIR agar langsung trigger saat semua file sudah siap!)
      setPhase('uploading');
      const readme = buildUnifiedReadme(snapshotA, snapshotB, merged, liveManifests, aiMerge, targetRepo);
      const report = buildMergeReportMarkdown(snapshotA, snapshotB, merged, aiMerge);

      const files: StarterFileInput[] = [
        { path: 'README.md', content: readme, message: 'docs: add unified repository README' },
        { path: 'MERGE_REPORT.md', content: report, message: 'docs: add lossless merge report' },
        ...liveManifests.map(m => ({
          path: `_merged_manifests/${m.filename}`,
          content: m.content,
          message: `chore: stage merged manifest ${m.filename}`,
        })),
        {
          path: '.github/workflows/merge-and-build-apk.yml',
          content: workflowYaml,
          message: 'ci: add automated lossless merge & APK build workflow',
        },
      ];

      await uploadStarterFilesToRepo(targetOwner, targetRepo, targetBranch, files, (cur, tot, p) => {
        setStepText(`2/3 Mengunggah ${cur}/${tot}: ${p}`);
      });

      // 3. Selesai — workflow langsung jalan otomatis karena push .github/workflows/merge-and-build-apk.yml
      setPhase('starting');
      setStepText('3/3 Memicu workflow Merge & Build APK di GitHub Actions...');

      const result: LaunchResult = {
        owner: targetOwner,
        repo: targetRepo,
        htmlUrl: targetHtmlUrl,
        actionsUrl: `${targetHtmlUrl}/actions`,
        isPrivate: targetPrivate,
      };
      setLaunchResult(result);
      setPhase('done');
      setStepText('');
    } catch (err: any) {
      setPhase('error');
      setErrorMsg(err?.message || 'Gagal menjalankan push otomatis ke GitHub.');
      setStepText('');
    }
  };

  const handleManualRefreshRun = async () => {
    if (!launchResult) return;
    setPolling(true);
    const run = await fetchLatestWorkflowRun(launchResult.owner, launchResult.repo);
    if (run) setWorkflowRun(run);
    setPolling(false);
  };

  const isBusy = phase === 'creating' || phase === 'uploading' || phase === 'starting';
  const statusInfo = formatRunStatus(workflowRun);

  return (
    <div className="space-y-4 animate-in fade-in duration-300">
      {/* KARTU UTAMA: 1 LANGKAH SAJA */}
      <div className="glass-panel rounded-3xl p-6 md:p-7 border border-emerald-500/35 bg-gradient-to-br from-emerald-500/[0.07] via-slate-950/75 to-cyan-500/[0.06] space-y-5">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-mono uppercase font-bold">
              <ShieldCheck className="w-3.5 h-3.5" /> 1 Klik · Retensi 100%
            </span>
            <span className="text-[11px] font-mono text-slate-300">
              {snapshotA.metadata.repo} + {snapshotB.metadata.repo} ({merged.retentionStats.depsAPreserved + merged.retentionStats.depsBPreserved} dep · {merged.retentionStats.modulesAPreserved + merged.retentionStats.modulesBPreserved} modul)
            </span>
          </div>
          <h3 className="text-xl md:text-2xl font-extrabold text-white flex items-center gap-2.5">
            <Rocket className="w-6 h-6 text-emerald-400 shrink-0" />
            Gabungkan, Push &amp; Build APK Otomatis
          </h3>
          <p className="text-xs md:text-sm text-slate-300 max-w-2xl leading-relaxed">
            Tanpa terminal dan tanpa unduh skrip. Cukup tekan satu tombol di bawah — aplikasi akan membuat repo baru, mendorong data &amp; workflow ke GitHub, lalu GitHub Actions otomatis menggabungkan seluruh file kedua repo dan membuild APK-nya.
          </p>
        </div>

        {/* Form 1-Baris Super Simpel */}
        <form onSubmit={handleOneClickLaunch} className="space-y-4">
          <div className="flex flex-col md:flex-row gap-3">
            <div className="flex-1">
              <label htmlFor="oneclick-repo-name" className="block text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1.5">
                {normalizedExisting ? 'Target Repo (dari Opsi Lanjutan)' : 'Nama Repositori Baru'}
              </label>
              <input
                id="oneclick-repo-name"
                type="text"
                disabled={isBusy || Boolean(normalizedExisting)}
                value={normalizedExisting ? `${normalizedExisting.owner}/${normalizedExisting.repo}` : repoName}
                onChange={e => setRepoName(e.target.value)}
                placeholder="nama-repo-gabungan"
                className="w-full bg-slate-950/80 border border-white/15 rounded-xl px-4 py-3 text-sm font-mono text-white outline-none focus:border-emerald-500/50 focus:ring-1 focus:ring-emerald-500/40 disabled:opacity-60"
              />
            </div>

            {!normalizedExisting && (
              <div className="md:w-36 flex flex-col justify-end">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setIsPrivate(v => !v)}
                  className={`w-full py-3 px-4 rounded-xl border text-xs font-mono font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-50 ${
                    isPrivate
                      ? 'bg-amber-500/15 border-amber-500/35 text-amber-200'
                      : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-200'
                  }`}
                >
                  {isPrivate ? <Lock className="w-4 h-4" /> : <Globe className="w-4 h-4" />}
                  {isPrivate ? 'Privat' : 'Publik'}
                </button>
              </div>
            )}

            <div className="md:w-auto flex flex-col justify-end">
              <button
                type="submit"
                disabled={isBusy || (!normalizedExisting && !repoName.trim())}
                className="w-full md:w-auto px-6 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-mono text-xs md:text-sm font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20 transition-all disabled:opacity-50"
              >
                {isBusy ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Memproses...
                  </>
                ) : hasGitHubToken ? (
                  <>
                    <Rocket className="w-4 h-4" /> Push &amp; Build APK
                  </>
                ) : (
                  <>
                    <KeyRound className="w-4 h-4" /> Atur Token Dulu
                  </>
                )}
              </button>
            </div>
          </div>

          {hasPrivateSource && (
            <p className="text-[11px] font-mono text-amber-300/90 flex items-start gap-2 bg-amber-500/[0.07] border border-amber-500/25 rounded-xl px-3.5 py-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Salah satu repo sumber bersifat <strong>Privat</strong>. Setelah repo baru dibuat, tambahkan secret <code className="text-white">SOURCE_REPO_TOKEN</code> di Settings → Secrets and variables → Actions agar GitHub Actions bisa mengkloning repo privat tersebut.
              </span>
            </p>
          )}
        </form>

        {/* Live Progress */}
        {isBusy && (
          <div className="rounded-2xl p-4 bg-slate-950/75 border border-cyan-500/30 flex items-center gap-3">
            <Loader2 className="w-5 h-5 animate-spin text-cyan-400 shrink-0" />
            <p className="text-xs md:text-sm font-mono text-cyan-200">{stepText || 'Menjalankan proses...'}</p>
          </div>
        )}

        {/* Error */}
        {phase === 'error' && errorMsg && (
          <div className="rounded-2xl p-4 bg-red-500/10 border border-red-500/35 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-red-300 text-xs md:text-sm flex-1 min-w-0">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
            {(errorMsg.toLowerCase().includes('token') || errorMsg.toLowerCase().includes('izin') || errorMsg.toLowerCase().includes('workflow')) && (
              <button
                type="button"
                onClick={onOpenGitHubSettings}
                className="px-3.5 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-red-100 text-xs font-mono font-bold shrink-0"
              >
                Perbaiki Token
              </button>
            )}
          </div>
        )}

        {/* SUKSES: Langsung Tunggu Build APK */}
        {phase === 'done' && launchResult && (
          <div className="rounded-2xl p-5 bg-emerald-500/[0.1] border border-emerald-500/40 space-y-4 animate-in fade-in duration-300">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <p className="text-sm md:text-base font-bold text-emerald-200 flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                  Beres! Data Ter-push &amp; Workflow Build APK Sedang Jalan
                </p>
                <p className="text-xs font-mono flex items-center gap-2">
                  <span className={statusInfo.tone}>{statusInfo.label}</span>
                  {polling && <Loader2 className="w-3 h-3 animate-spin text-slate-400" />}
                </p>
              </div>
              <button
                type="button"
                onClick={handleManualRefreshRun}
                disabled={polling}
                className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-mono text-slate-200 inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${polling ? 'animate-spin' : ''}`} /> Cek Status
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <a
                href={workflowRun?.htmlUrl || launchResult.actionsUrl}
                target="_blank"
                rel="noreferrer"
                className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-mono text-xs font-extrabold uppercase tracking-wider inline-flex items-center gap-2 transition-colors"
              >
                Tunggu &amp; Unduh APK di GitHub Actions <ExternalLink className="w-4 h-4" />
              </a>
              <a
                href={launchResult.htmlUrl}
                target="_blank"
                rel="noreferrer"
                className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-mono text-xs inline-flex items-center gap-2 transition-colors"
              >
                Buka Repositori Baru <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            <p className="text-[11px] text-slate-300 leading-relaxed">
              Begitu status berubah hijau (<strong>Success</strong>), unduh file APK di bagian <strong>Artifacts → app-debug-apk</strong> pada halaman GitHub Actions tersebut.
            </p>
          </div>
        )}
      </div>

      {/* TOGGLE OPSI LANJUTAN (Tertutup default agar tidak membingungkan!) */}
      <div className="glass-panel rounded-2xl border border-white/10 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowAdvanced(v => !v)}
          className="w-full px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-white/[0.02] transition-colors text-left"
        >
          <span className="text-xs font-mono uppercase tracking-wider text-slate-300 inline-flex items-center gap-2">
            <Settings2 className="w-4 h-4 text-slate-400" />
            Opsi Lanjutan (Repo Lama · Konflik · Manifest · Workflow · AI)
          </span>
          {showAdvanced ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
        </button>

        {showAdvanced && (
          <div className="px-5 pb-5">
            <CompareMergeAdvanced
              existingRepoUrl={existingRepoUrl}
              onExistingRepoUrlChange={setExistingRepoUrl}
              conflictDeps={conflictDeps}
              overrides={overrides}
              onSetOverride={(name, next) =>
                setOverrides(prev => ({ ...prev, [name.toLowerCase()]: next }))
              }
              onResetOverrides={() => setOverrides({})}
              liveManifests={liveManifests}
              bashScript={bashScript}
              psScript={psScript}
              workflowYaml={workflowYaml}
              merged={merged}
              resolvedDeps={resolvedDeps}
              aiMerge={aiMerge}
              aiMergeLoading={aiMergeLoading}
              aiMergeError={aiMergeError}
              onGenerateMergeAI={onGenerateMergeAI}
              onExportMD={() =>
                downloadText(
                  `unified-${snapshotA.metadata.repo}-${snapshotB.metadata.repo}.md`,
                  buildMergeMarkdown(snapshotA, snapshotB, merged, liveManifests, aiMerge),
                  'text/markdown'
                )
              }
              onExportJSON={() =>
                downloadText(
                  `unified-${snapshotA.metadata.repo}-${snapshotB.metadata.repo}.json`,
                  JSON.stringify({ repoA: snapshotA.metadata.fullName, repoB: snapshotB.metadata.fullName, merged, aiMerge }, null, 2),
                  'application/json'
                )
              }
            />
          </div>
        )}
      </div>
    </div>
  );
};

export default CompareMergeTab;

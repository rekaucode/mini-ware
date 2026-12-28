/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  MergedBlueprintData,
  MergedDependencyItem,
  MergedManifestArtifact,
  AIMergeBlueprint,
} from '../../types';
import { DependencyOverride } from '../../services/mergeScriptService';
import { normalizeTargetRepoUrl } from '../../services/githubService';
import CompareMergeDeepPanel from './CompareMergeDeepPanel';
import {
  SlidersHorizontal,
  RotateCcw,
  FileCode2,
  Copy,
  Check,
  Download,
  Terminal,
  Sparkles,
  Loader2,
  Link2,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';

interface CompareMergeAdvancedProps {
  existingRepoUrl: string;
  onExistingRepoUrlChange: (val: string) => void;
  conflictDeps: { name: string; versionA: string; versionB: string }[];
  overrides: Record<string, DependencyOverride>;
  onSetOverride: (name: string, next: DependencyOverride) => void;
  onResetOverrides: () => void;
  liveManifests: MergedManifestArtifact[];
  bashScript: string;
  psScript: string;
  workflowYaml: string;
  merged: MergedBlueprintData;
  resolvedDeps: MergedDependencyItem[];
  aiMerge: AIMergeBlueprint | null;
  aiMergeLoading: boolean;
  aiMergeError: string | null;
  onGenerateMergeAI: () => void;
  onExportMD: () => void;
  onExportJSON: () => void;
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

const CompareMergeAdvanced: React.FC<CompareMergeAdvancedProps> = ({
  existingRepoUrl,
  onExistingRepoUrlChange,
  conflictDeps,
  overrides,
  onSetOverride,
  onResetOverrides,
  liveManifests,
  bashScript,
  psScript,
  workflowYaml,
  merged,
  resolvedDeps,
  aiMerge,
  aiMergeLoading,
  aiMergeError,
  onGenerateMergeAI,
  onExportMD,
  onExportJSON,
}) => {
  const [activeSub, setActiveSub] = useState<'repo' | 'conflicts' | 'manifests' | 'workflow' | 'ai'>('repo');
  const [activeManifestIdx, setActiveManifestIdx] = useState(0);
  const [scriptKind, setScriptKind] = useState<'bash' | 'powershell'>('bash');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const activeOverrideCount = Object.values(overrides).filter(o => o.mode !== 'auto').length;
  const normalizedExisting = existingRepoUrl.trim() ? normalizeTargetRepoUrl(existingRepoUrl) : null;
  const safeManifestIdx = Math.min(activeManifestIdx, Math.max(0, liveManifests.length - 1));
  const activeManifest = liveManifests[safeManifestIdx];
  const activeScript = scriptKind === 'bash' ? bashScript : psScript;
  const activeScriptFile = scriptKind === 'bash' ? 'merge-and-push.sh' : 'merge-and-push.ps1';

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  return (
    <div className="pt-4 border-t border-white/10 space-y-4 animate-in fade-in duration-200">
      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {([
            { id: 'repo', label: 'Pakai Repo Lama', icon: Link2 },
            ...(conflictDeps.length > 0
              ? [{ id: 'conflicts', label: `Konflik (${conflictDeps.length})`, icon: SlidersHorizontal }]
              : []),
            { id: 'manifests', label: `Manifest (${liveManifests.length})`, icon: FileCode2 },
            { id: 'workflow', label: 'Workflow & Skrip', icon: Terminal },
            { id: 'ai', label: 'Cetak Biru AI', icon: Sparkles },
          ] as { id: typeof activeSub; label: string; icon: React.ElementType }[]).map(tab => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSub(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-mono border inline-flex items-center gap-1.5 transition-colors ${
                  activeSub === tab.id
                    ? 'bg-cyan-500/20 text-cyan-100 border-cyan-500/40'
                    : 'bg-white/5 text-slate-400 border-transparent hover:text-white'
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
            onClick={onExportMD}
            className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-mono text-slate-300 flex items-center gap-1"
          >
            <Download className="w-3 h-3" /> .MD
          </button>
          <button
            type="button"
            onClick={onExportJSON}
            className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-mono text-slate-300 flex items-center gap-1"
          >
            <Download className="w-3 h-3" /> .JSON
          </button>
        </div>
      </div>

      {/* Sub: Existing Repo */}
      {activeSub === 'repo' && (
        <div className="rounded-xl bg-slate-950/60 border border-white/10 p-4 space-y-2.5">
          <label className="block text-xs font-mono text-slate-300">
            Jika sudah punya repo kosong di GitHub, tempel URL di sini (opsional — kosongkan untuk buat repo baru otomatis):
          </label>
          <input
            type="text"
            value={existingRepoUrl}
            onChange={e => onExistingRepoUrlChange(e.target.value)}
            placeholder="https://github.com/username/repo-tujuan"
            className="w-full bg-slate-900/90 border border-white/15 rounded-xl px-3.5 py-2.5 text-xs font-mono text-white outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/40"
          />
          {existingRepoUrl.trim() && (
            <p className={`text-[11px] font-mono flex items-center gap-1.5 ${normalizedExisting ? 'text-emerald-300' : 'text-amber-300'}`}>
              {normalizedExisting ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" /> Tombol utama di atas akan push langsung ke {normalizedExisting.htmlUrl}
                </>
              ) : (
                <>
                  <AlertCircle className="w-3.5 h-3.5" /> Format URL belum valid. Gunakan https://github.com/owner/repo
                </>
              )}
            </p>
          )}
        </div>
      )}

      {/* Sub: Conflict Resolver */}
      {activeSub === 'conflicts' && conflictDeps.length > 0 && (
        <div className="rounded-xl bg-slate-950/60 border border-amber-500/25 overflow-hidden">
          <div className="px-4 py-2.5 bg-amber-500/[0.05] border-b border-white/5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <span>Pilih versi dependensi jika ingin menimpa pilihan otomatis sebelum menekan tombol Push.</span>
            {activeOverrideCount > 0 && (
              <button
                type="button"
                onClick={onResetOverrides}
                className="px-2 py-1 rounded bg-white/5 hover:bg-white/10 text-slate-200 font-mono inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" /> Reset ({activeOverrideCount})
              </button>
            )}
          </div>
          <div className="max-h-[280px] overflow-y-auto divide-y divide-white/5">
            {conflictDeps.map(dep => {
              const ov: DependencyOverride = overrides[dep.name.toLowerCase()] || { mode: 'auto' };
              return (
                <div key={dep.name} className="px-4 py-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-mono font-bold text-white truncate">{dep.name}</p>
                    <p className="text-[11px] font-mono text-slate-400">
                      <span className="text-violet-300">A: {dep.versionA}</span>
                      <span className="mx-1.5 text-slate-600">vs</span>
                      <span className="text-cyan-300">B: {dep.versionB}</span>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {([
                      { id: 'auto', label: 'Otomatis' },
                      { id: 'A', label: `A (${dep.versionA})` },
                      { id: 'B', label: `B (${dep.versionB})` },
                      { id: 'custom', label: 'Kustom' },
                    ] as const).map(opt => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onSetOverride(dep.name, {
                            mode: opt.id,
                            customVersion: ov.customVersion ?? dep.versionA,
                          })
                        }
                        className={`px-2 py-1 rounded text-[10px] font-mono border ${
                          ov.mode === opt.id
                            ? 'bg-emerald-500/20 text-emerald-100 border-emerald-500/40'
                            : 'bg-white/5 text-slate-400 border-transparent hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                    {ov.mode === 'custom' && (
                      <input
                        type="text"
                        value={ov.customVersion || ''}
                        onChange={e =>
                          onSetOverride(dep.name, { mode: 'custom', customVersion: e.target.value })
                        }
                        placeholder="^1.0.0"
                        className="w-24 bg-slate-900 border border-amber-500/40 rounded px-2 py-1 text-[10px] font-mono text-white outline-none"
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Sub: Manifests */}
      {activeSub === 'manifests' && activeManifest && (
        <div className="rounded-xl bg-slate-950/60 border border-white/10 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-white/5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {liveManifests.map((m, idx) => (
                <button
                  key={m.filename}
                  type="button"
                  onClick={() => setActiveManifestIdx(idx)}
                  className={`px-2.5 py-1 rounded text-[11px] font-mono border ${
                    idx === safeManifestIdx
                      ? 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40'
                      : 'bg-white/5 text-slate-400 border-transparent hover:text-white'
                  }`}
                >
                  {m.filename}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => copyText(activeManifest.filename, activeManifest.content)}
              className="px-2.5 py-1 rounded bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-mono text-slate-200 inline-flex items-center gap-1"
            >
              {copiedKey === activeManifest.filename ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              Salin
            </button>
          </div>
          <pre className="p-4 text-xs font-mono text-slate-200 overflow-x-auto max-h-[300px] overflow-y-auto">
            <code>{activeManifest.content}</code>
          </pre>
        </div>
      )}

      {/* Sub: Workflow & Script */}
      {activeSub === 'workflow' && (
        <div className="space-y-3">
          <div className="rounded-xl bg-slate-950/60 border border-white/10 overflow-hidden">
            <div className="px-4 py-2.5 border-b border-white/5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-mono font-bold text-emerald-300">
                .github/workflows/merge-and-build-apk.yml
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => copyText('wf', workflowYaml)}
                  className="px-2.5 py-1 rounded bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-mono text-slate-200 inline-flex items-center gap-1"
                >
                  {copiedKey === 'wf' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  Salin YAML
                </button>
                <button
                  type="button"
                  onClick={() => downloadText('merge-and-build-apk.yml', workflowYaml, 'text/yaml')}
                  className="px-2.5 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-[11px] font-mono text-emerald-200 inline-flex items-center gap-1"
                >
                  <Download className="w-3 h-3" /> Unduh
                </button>
              </div>
            </div>
            <pre className="p-4 text-[11px] font-mono text-slate-300 overflow-x-auto max-h-[260px] overflow-y-auto">
              <code>{workflowYaml}</code>
            </pre>
          </div>

          <div className="rounded-xl bg-slate-950/60 border border-white/10 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-mono text-slate-300">Skrip lokal (cadangan):</span>
              <button
                type="button"
                onClick={() => setScriptKind('bash')}
                className={`px-2 py-0.5 rounded text-[11px] font-mono border ${
                  scriptKind === 'bash' ? 'bg-cyan-500/20 text-cyan-100 border-cyan-500/40' : 'bg-white/5 text-slate-400 border-transparent'
                }`}
              >
                .sh
              </button>
              <button
                type="button"
                onClick={() => setScriptKind('powershell')}
                className={`px-2 py-0.5 rounded text-[11px] font-mono border ${
                  scriptKind === 'powershell' ? 'bg-cyan-500/20 text-cyan-100 border-cyan-500/40' : 'bg-white/5 text-slate-400 border-transparent'
                }`}
              >
                .ps1
              </button>
            </div>
            <button
              type="button"
              onClick={() => downloadText(activeScriptFile, activeScript, 'text/plain')}
              className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-mono text-slate-200 inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" /> Unduh {activeScriptFile}
            </button>
          </div>
        </div>
      )}

      {/* Sub: AI Blueprint */}
      {activeSub === 'ai' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onGenerateMergeAI}
              disabled={aiMergeLoading}
              className="px-3.5 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-100 border border-emerald-500/40 font-mono text-xs font-bold uppercase tracking-wider flex items-center gap-2 disabled:opacity-50"
            >
              {aiMergeLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              {aiMerge ? 'Perbarui AI' : 'Buat Cetak Biru AI'}
            </button>
          </div>
          <CompareMergeDeepPanel
            merged={merged}
            resolvedDeps={resolvedDeps}
            aiMerge={aiMerge}
            aiMergeLoading={aiMergeLoading}
            aiMergeError={aiMergeError}
            onGenerateMergeAI={onGenerateMergeAI}
          />
        </div>
      )}
    </div>
  );
};

export default CompareMergeAdvanced;

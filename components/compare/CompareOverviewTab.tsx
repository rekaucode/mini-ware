/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { RepoSnapshot, ComparisonDiffData, AIComparisonInsight } from '../../types';
import {
  Sparkles,
  Scale,
  CheckCircle2,
  XCircle,
  Loader2,
  Layers,
  AlertTriangle,
  Compass,
  FileCode2,
} from 'lucide-react';

interface CompareOverviewTabProps {
  snapshotA: RepoSnapshot;
  snapshotB: RepoSnapshot;
  diff: ComparisonDiffData;
  aiInsight: AIComparisonInsight | null;
  aiError: string | null;
  aiLoading: boolean;
  onRetryAI: () => void;
}

const StatusDot: React.FC<{ enabled: boolean; label: string }> = ({ enabled, label }) => (
  <span
    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-mono border ${
      enabled
        ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20'
        : 'bg-slate-900/60 text-slate-500 border-white/5'
    }`}
  >
    {enabled ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
    {label}
  </span>
);

const CompareOverviewTab: React.FC<CompareOverviewTabProps> = ({
  snapshotA,
  snapshotB,
  diff,
  aiInsight,
  aiError,
  aiLoading,
  onRetryAI,
}) => {
  const maxPct = Math.max(
    1,
    ...diff.languageComparison.slice(0, 10).flatMap(l => [l.pctA, l.pctB])
  );

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* AI Brief Banner / Executive Summary */}
      {aiLoading ? (
        <div className="glass-panel rounded-2xl p-6 border border-cyan-500/20 flex items-center gap-4">
          <Loader2 className="w-5 h-5 animate-spin text-cyan-400 shrink-0" />
          <div>
            <p className="text-sm font-mono font-bold text-cyan-300 uppercase tracking-wider">
              Synthesizing Architecture Brief...
            </p>
            <p className="text-xs text-slate-400 mt-1">
              Analyzing stack differences, dependency drift, and module layout patterns with AI.
            </p>
          </div>
        </div>
      ) : aiError ? (
        <div className="glass-panel rounded-2xl p-4 border border-amber-500/30 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3 text-amber-300">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-mono font-bold">AI Brief Unavailable</p>
              <p className="text-xs text-amber-200/80 mt-0.5">{aiError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRetryAI}
            className="px-3 py-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-200 text-xs font-mono transition-colors"
          >
            RETRY_AI_BRIEF
          </button>
        </div>
      ) : aiInsight ? (
        <div className="glass-panel rounded-2xl p-6 border border-cyan-500/20 space-y-4">
          <div className="flex items-center gap-2 text-cyan-300 font-mono text-xs uppercase tracking-wider font-bold">
            <Sparkles className="w-4 h-4" />
            Executive Architecture Brief
          </div>
          <p className="text-slate-200 text-sm md:text-base leading-relaxed">
            {aiInsight.executiveSummary}
          </p>
          {aiInsight.recommendation && (
            <div className="rounded-xl bg-slate-950/60 border border-white/10 p-4 flex items-start gap-3">
              <Compass className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-[11px] font-mono uppercase tracking-wider text-emerald-400 font-bold mb-1">
                  Recommendation
                </p>
                <p className="text-xs md:text-sm text-slate-300 leading-relaxed">
                  {aiInsight.recommendation}
                </p>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="glass-panel rounded-2xl p-4 border border-white/10 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-mono text-slate-400">
            AI architectural narrative was skipped. Deterministic stack, dependency, and layout diffs are ready below.
          </p>
          <button
            type="button"
            onClick={onRetryAI}
            className="px-3 py-1.5 rounded-lg bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-cyan-300 text-xs font-mono flex items-center gap-1.5 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" /> GENERATE_AI_BRIEF
          </button>
        </div>
      )}

      {/* Quick Diff Metric Tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-panel rounded-2xl p-4">
          <p className="text-[10px] font-mono uppercase tracking-wider text-slate-500">Shared Deps</p>
          <p className="text-2xl font-bold font-mono text-white mt-1">{diff.sharedDeps.length}</p>
          <p className="text-[11px] font-mono text-amber-400 mt-1">
            {diff.versionDiffCount} version drift{diff.versionDiffCount === 1 ? '' : 's'}
          </p>
        </div>
        <div className="glass-panel rounded-2xl p-4">
          <p className="text-[10px] font-mono uppercase tracking-wider text-slate-500">Unique Deps</p>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl font-bold font-mono text-violet-300">{diff.onlyADeps.length}</span>
            <span className="text-xs font-mono text-slate-500">vs</span>
            <span className="text-2xl font-bold font-mono text-cyan-300">{diff.onlyBDeps.length}</span>
          </div>
          <p className="text-[11px] font-mono text-slate-500 mt-1">Repo A vs Repo B</p>
        </div>
        <div className="glass-panel rounded-2xl p-4">
          <p className="text-[10px] font-mono uppercase tracking-wider text-slate-500">Shared Modules</p>
          <p className="text-2xl font-bold font-mono text-white mt-1">{diff.sharedModules.length}</p>
          <p className="text-[11px] font-mono text-slate-500 mt-1">
            {diff.onlyAModules.length} A-only · {diff.onlyBModules.length} B-only
          </p>
        </div>
        <div className="glass-panel rounded-2xl p-4">
          <p className="text-[10px] font-mono uppercase tracking-wider text-slate-500">Code Files</p>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl font-bold font-mono text-violet-300">{snapshotA.totalFilteredFiles}</span>
            <span className="text-xs font-mono text-slate-500">vs</span>
            <span className="text-2xl font-bold font-mono text-cyan-300">{snapshotB.totalFilteredFiles}</span>
          </div>
          <p className="text-[11px] font-mono text-slate-500 mt-1">
            {snapshotA.truncated || snapshotB.truncated ? 'Large tree (sampled)' : 'Full git tree'}
          </p>
        </div>
      </div>

      {/* Side-by-Side Language / Stack Distribution */}
      <div className="glass-panel rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-mono font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <FileCode2 className="w-4 h-4 text-violet-400" />
            Stack &amp; Language Composition
          </h4>
          <div className="flex items-center gap-4 text-[11px] font-mono">
            <span className="flex items-center gap-1.5 text-violet-300">
              <span className="w-2.5 h-2.5 rounded-sm bg-violet-500" /> {snapshotA.metadata.repo}
            </span>
            <span className="flex items-center gap-1.5 text-cyan-300">
              <span className="w-2.5 h-2.5 rounded-sm bg-cyan-500" /> {snapshotB.metadata.repo}
            </span>
          </div>
        </div>

        <div className="space-y-3">
          {diff.languageComparison.slice(0, 10).map(item => (
            <div key={item.label} className="grid grid-cols-1 md:grid-cols-12 items-center gap-2 md:gap-4">
              <div className="md:col-span-3 flex items-center gap-2">
                <span className="text-xs font-mono text-slate-200 truncate">{item.label}</span>
                {item.status === 'onlyA' && (
                  <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300 border border-violet-500/30">
                    Only A
                  </span>
                )}
                {item.status === 'onlyB' && (
                  <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                    Only B
                  </span>
                )}
              </div>
              <div className="md:col-span-9 space-y-1.5">
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-2 bg-slate-900 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-violet-500 rounded-full transition-all duration-500"
                      style={{ width: `${Math.min(100, (item.pctA / maxPct) * 100)}%` }}
                    />
                  </div>
                  <span className="w-20 text-right text-[11px] font-mono text-violet-300">
                    {item.pctA.toFixed(1)}% ({item.countA})
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-2 bg-slate-900 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-cyan-500 rounded-full transition-all duration-500"
                      style={{ width: `${Math.min(100, (item.pctB / maxPct) * 100)}%` }}
                    />
                  </div>
                  <span className="w-20 text-right text-[11px] font-mono text-cyan-300">
                    {item.pctB.toFixed(1)}% ({item.countB})
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Tooling & Infrastructure Matrix */}
        <div className="pt-4 border-t border-white/5 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl bg-slate-950/50 border border-violet-500/20 p-4 space-y-2">
            <p className="text-[11px] font-mono uppercase tracking-wider text-violet-300 font-bold">
              {snapshotA.metadata.fullName}
            </p>
            <div className="flex flex-wrap gap-2">
              <StatusDot enabled={snapshotA.hasTests} label="Tests" />
              <StatusDot enabled={snapshotA.hasDocker} label="Docker" />
              <StatusDot enabled={snapshotA.hasCi} label="CI/CD" />
            </div>
            {snapshotA.manifestSources.length > 0 && (
              <p className="text-[11px] font-mono text-slate-400">
                Manifests: {snapshotA.manifestSources.join(', ')}
              </p>
            )}
          </div>
          <div className="rounded-xl bg-slate-950/50 border border-cyan-500/20 p-4 space-y-2">
            <p className="text-[11px] font-mono uppercase tracking-wider text-cyan-300 font-bold">
              {snapshotB.metadata.fullName}
            </p>
            <div className="flex flex-wrap gap-2">
              <StatusDot enabled={snapshotB.hasTests} label="Tests" />
              <StatusDot enabled={snapshotB.hasDocker} label="Docker" />
              <StatusDot enabled={snapshotB.hasCi} label="CI/CD" />
            </div>
            {snapshotB.manifestSources.length > 0 && (
              <p className="text-[11px] font-mono text-slate-400">
                Manifests: {snapshotB.manifestSources.join(', ')}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Config Files Diff */}
      {(diff.sharedConfigs.length > 0 || diff.onlyAConfigs.length > 0 || diff.onlyBConfigs.length > 0) && (
        <div className="glass-panel rounded-2xl p-6 space-y-4">
          <h4 className="text-sm font-mono font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <Layers className="w-4 h-4 text-emerald-400" />
            Configuration &amp; Build Files
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-xl bg-slate-950/50 border border-violet-500/20 p-4">
              <p className="text-[10px] font-mono uppercase tracking-wider text-violet-300 mb-2">
                Only in A ({diff.onlyAConfigs.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {diff.onlyAConfigs.length === 0 ? (
                  <span className="text-xs font-mono text-slate-600">None</span>
                ) : (
                  diff.onlyAConfigs.map(c => (
                    <span key={c} className="px-2 py-0.5 rounded bg-violet-500/10 text-violet-200 border border-violet-500/20 text-[11px] font-mono">
                      {c}
                    </span>
                  ))
                )}
              </div>
            </div>
            <div className="rounded-xl bg-slate-950/50 border border-white/10 p-4">
              <p className="text-[10px] font-mono uppercase tracking-wider text-slate-300 mb-2">
                Shared ({diff.sharedConfigs.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {diff.sharedConfigs.length === 0 ? (
                  <span className="text-xs font-mono text-slate-600">None</span>
                ) : (
                  diff.sharedConfigs.map(c => (
                    <span key={c} className="px-2 py-0.5 rounded bg-white/5 text-slate-200 border border-white/10 text-[11px] font-mono">
                      {c}
                    </span>
                  ))
                )}
              </div>
            </div>
            <div className="rounded-xl bg-slate-950/50 border border-cyan-500/20 p-4">
              <p className="text-[10px] font-mono uppercase tracking-wider text-cyan-300 mb-2">
                Only in B ({diff.onlyBConfigs.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {diff.onlyBConfigs.length === 0 ? (
                  <span className="text-xs font-mono text-slate-600">None</span>
                ) : (
                  diff.onlyBConfigs.map(c => (
                    <span key={c} className="px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-200 border border-cyan-500/20 text-[11px] font-mono">
                      {c}
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* AI Stack Matrix */}
      {aiInsight && aiInsight.stackComparison.length > 0 && (
        <div className="glass-panel rounded-2xl p-6 space-y-4 overflow-hidden">
          <h4 className="text-sm font-mono font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <Scale className="w-4 h-4 text-cyan-400" />
            Stack Comparison Matrix
          </h4>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-[11px] font-mono uppercase tracking-wider text-slate-400">
                  <th className="py-3 pr-4">Dimension</th>
                  <th className="py-3 px-4 text-violet-300">{snapshotA.metadata.repo} (A)</th>
                  <th className="py-3 px-4 text-cyan-300">{snapshotB.metadata.repo} (B)</th>
                  <th className="py-3 pl-4 text-emerald-300">Verdict</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-xs md:text-sm">
                {aiInsight.stackComparison.map((row, idx) => (
                  <tr key={idx} className="hover:bg-white/[0.02] transition-colors">
                    <td className="py-3 pr-4 font-mono text-slate-300 font-semibold whitespace-nowrap">
                      {row.category}
                    </td>
                    <td className="py-3 px-4 text-slate-300">{row.repoA}</td>
                    <td className="py-3 px-4 text-slate-300">{row.repoB}</td>
                    <td className="py-3 pl-4 text-slate-400">{row.verdict}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Architectural Trade-offs */}
      {aiInsight && aiInsight.tradeoffs.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {aiInsight.tradeoffs.map((t, idx) => (
            <div key={idx} className="glass-panel rounded-2xl p-5 space-y-3">
              <h5 className="text-sm font-mono font-bold text-white">{t.title}</h5>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl bg-violet-500/5 border border-violet-500/20 p-3">
                  <p className="text-[10px] font-mono uppercase text-violet-300 mb-1">
                    {snapshotA.metadata.repo}
                  </p>
                  <p className="text-slate-300 leading-relaxed">{t.repoAStrength}</p>
                </div>
                <div className="rounded-xl bg-cyan-500/5 border border-cyan-500/20 p-3">
                  <p className="text-[10px] font-mono uppercase text-cyan-300 mb-1">
                    {snapshotB.metadata.repo}
                  </p>
                  <p className="text-slate-300 leading-relaxed">{t.repoBStrength}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default CompareOverviewTab;

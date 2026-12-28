/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { RepoSnapshot, ComparisonDiffData, AIComparisonInsight } from '../../types';
import { Search, Package, AlertTriangle, CheckCircle2, Sparkles } from 'lucide-react';

interface CompareDependenciesTabProps {
  snapshotA: RepoSnapshot;
  snapshotB: RepoSnapshot;
  diff: ComparisonDiffData;
  aiInsight: AIComparisonInsight | null;
}

type DepFilter = 'all' | 'shared' | 'drift' | 'onlyA' | 'onlyB';

const CompareDependenciesTab: React.FC<CompareDependenciesTabProps> = ({
  snapshotA,
  snapshotB,
  diff,
  aiInsight,
}) => {
  const [filter, setFilter] = useState<DepFilter>('all');
  const [query, setQuery] = useState('');

  const normalizedQuery = query.trim().toLowerCase();

  const filteredShared = useMemo(() => {
    return diff.sharedDeps.filter(d => {
      if (filter === 'drift' && d.sameVersion) return false;
      if (filter === 'onlyA' || filter === 'onlyB') return false;
      if (normalizedQuery && !d.name.toLowerCase().includes(normalizedQuery)) return false;
      return true;
    });
  }, [diff.sharedDeps, filter, normalizedQuery]);

  const filteredOnlyA = useMemo(() => {
    if (filter === 'shared' || filter === 'drift' || filter === 'onlyB') return [];
    return diff.onlyADeps.filter(d => !normalizedQuery || d.name.toLowerCase().includes(normalizedQuery));
  }, [diff.onlyADeps, filter, normalizedQuery]);

  const filteredOnlyB = useMemo(() => {
    if (filter === 'shared' || filter === 'drift' || filter === 'onlyA') return [];
    return diff.onlyBDeps.filter(d => !normalizedQuery || d.name.toLowerCase().includes(normalizedQuery));
  }, [diff.onlyBDeps, filter, normalizedQuery]);

  const hasNoManifests = snapshotA.dependencies.length === 0 && snapshotB.dependencies.length === 0;

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* AI Dependency Highlights */}
      {aiInsight && aiInsight.dependencyHighlights.length > 0 && (
        <div className="glass-panel rounded-2xl p-5 space-y-3 border border-cyan-500/20">
          <div className="flex items-center gap-2 text-cyan-300 font-mono text-xs uppercase tracking-wider font-bold">
            <Sparkles className="w-4 h-4" />
            AI Dependency Insights
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {aiInsight.dependencyHighlights.map((h, i) => (
              <div
                key={i}
                className="rounded-xl bg-slate-950/60 border border-white/10 p-3.5 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase font-bold border ${
                      h.impact === 'high'
                        ? 'bg-red-500/15 text-red-300 border-red-500/30'
                        : h.impact === 'medium'
                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                        : 'bg-slate-500/15 text-slate-300 border-slate-500/30'
                    }`}
                  >
                    {h.impact} impact
                  </span>
                  <span
                    className={`text-[10px] font-mono uppercase ${
                      h.favor === 'A'
                        ? 'text-violet-300'
                        : h.favor === 'B'
                        ? 'text-cyan-300'
                        : 'text-emerald-300'
                    }`}
                  >
                    {h.favor === 'A'
                      ? `Favors ${snapshotA.metadata.repo}`
                      : h.favor === 'B'
                      ? `Favors ${snapshotB.metadata.repo}`
                      : 'Balanced'}
                  </span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{h.insight}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {hasNoManifests ? (
        <div className="glass-panel rounded-2xl p-10 text-center space-y-2">
          <Package className="w-8 h-8 text-slate-500 mx-auto" />
          <p className="text-sm font-mono text-slate-300">No supported dependency manifests detected.</p>
          <p className="text-xs text-slate-500">
            Supported manifests: package.json, requirements.txt, pyproject.toml, go.mod, Cargo.toml, composer.json, pubspec.yaml.
          </p>
        </div>
      ) : (
        <>
          {/* Filter Toolbar */}
          <div className="glass-panel rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap gap-2">
              {([
                { id: 'all', label: `All (${diff.sharedDeps.length + diff.onlyADeps.length + diff.onlyBDeps.length})` },
                { id: 'shared', label: `Shared (${diff.sharedDeps.length})` },
                { id: 'drift', label: `Version Drift (${diff.versionDiffCount})` },
                { id: 'onlyA', label: `Only A (${diff.onlyADeps.length})` },
                { id: 'onlyB', label: `Only B (${diff.onlyBDeps.length})` },
              ] as { id: DepFilter; label: string }[]).map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-all border ${
                    filter === tab.id
                      ? tab.id === 'drift'
                        ? 'bg-amber-500/20 text-amber-200 border-amber-500/40'
                        : tab.id === 'onlyA'
                        ? 'bg-violet-500/20 text-violet-200 border-violet-500/40'
                        : tab.id === 'onlyB'
                        ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                        : 'bg-white/15 text-white border-white/20'
                      : 'bg-white/5 text-slate-400 border-transparent hover:text-white hover:bg-white/10'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative min-w-[220px]">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Filter packages..."
                className="w-full bg-slate-950/60 border border-white/10 rounded-lg pl-9 pr-3 py-1.5 text-xs font-mono text-white placeholder:text-slate-600 focus:ring-1 focus:ring-cyan-500/50 focus:border-cyan-500/50 outline-none"
              />
            </div>
          </div>

          {/* Shared & Version Drift Table */}
          {filteredShared.length > 0 && (
            <div className="glass-panel rounded-2xl overflow-hidden">
              <div className="px-5 py-3 border-b border-white/5 flex items-center justify-between">
                <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-200">
                  Shared Dependencies ({filteredShared.length})
                </h4>
                {diff.versionDiffCount > 0 && (
                  <span className="text-[11px] font-mono text-amber-300 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {diff.versionDiffCount} mismatched version{diff.versionDiffCount === 1 ? '' : 's'}
                  </span>
                )}
              </div>
              <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
                <table className="w-full text-left border-collapse font-mono text-xs">
                  <thead className="sticky top-0 bg-slate-950/95 backdrop-blur-md border-b border-white/10 text-[10px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="py-2.5 px-5">Package</th>
                      <th className="py-2.5 px-4 text-violet-300">{snapshotA.metadata.repo} (A)</th>
                      <th className="py-2.5 px-4 text-cyan-300">{snapshotB.metadata.repo} (B)</th>
                      <th className="py-2.5 px-5 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {filteredShared.map(dep => (
                      <tr
                        key={dep.name}
                        className={dep.sameVersion ? 'hover:bg-white/[0.02]' : 'bg-amber-500/[0.05] hover:bg-amber-500/[0.08]'}
                      >
                        <td className="py-2.5 px-5 text-slate-100 font-semibold">{dep.name}</td>
                        <td className="py-2.5 px-4">
                          <span className="text-violet-200">{dep.versionA}</span>
                          <span className="ml-2 text-[10px] text-slate-500">{dep.sourceA}</span>
                        </td>
                        <td className="py-2.5 px-4">
                          <span className="text-cyan-200">{dep.versionB}</span>
                          <span className="ml-2 text-[10px] text-slate-500">{dep.sourceB}</span>
                        </td>
                        <td className="py-2.5 px-5 text-right">
                          {dep.sameVersion ? (
                            <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                              <CheckCircle2 className="w-3 h-3" /> MATCH
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                              <AlertTriangle className="w-3 h-3" /> DRIFT
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Side-by-Side Unique Dependencies */}
          {(filteredOnlyA.length > 0 || filteredOnlyB.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Only A */}
              <div className="glass-panel rounded-2xl overflow-hidden border border-violet-500/20">
                <div className="px-5 py-3 border-b border-white/5 bg-violet-500/5 flex items-center justify-between">
                  <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-violet-300 truncate">
                    Only in {snapshotA.metadata.repo} ({filteredOnlyA.length})
                  </h4>
                  <span className="text-[10px] font-mono text-slate-400">
                    {snapshotA.manifestSources[0] || 'manifest'}
                  </span>
                </div>
                <div className="max-h-[380px] overflow-y-auto divide-y divide-white/5">
                  {filteredOnlyA.length === 0 ? (
                    <p className="p-5 text-xs font-mono text-slate-500 text-center">No matching unique dependencies.</p>
                  ) : (
                    filteredOnlyA.map((dep, idx) => (
                      <div key={`${dep.name}-${dep.source}-${idx}`} className="px-5 py-2.5 flex items-center justify-between gap-3 text-xs font-mono hover:bg-white/[0.02]">
                        <div className="min-w-0">
                          <p className="text-slate-100 truncate">{dep.name}</p>
                          <p className="text-[10px] text-slate-500">{dep.source}</p>
                        </div>
                        <span className="text-violet-300 shrink-0 text-[11px]">{dep.version}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Only B */}
              <div className="glass-panel rounded-2xl overflow-hidden border border-cyan-500/20">
                <div className="px-5 py-3 border-b border-white/5 bg-cyan-500/5 flex items-center justify-between">
                  <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-cyan-300 truncate">
                    Only in {snapshotB.metadata.repo} ({filteredOnlyB.length})
                  </h4>
                  <span className="text-[10px] font-mono text-slate-400">
                    {snapshotB.manifestSources[0] || 'manifest'}
                  </span>
                </div>
                <div className="max-h-[380px] overflow-y-auto divide-y divide-white/5">
                  {filteredOnlyB.length === 0 ? (
                    <p className="p-5 text-xs font-mono text-slate-500 text-center">No matching unique dependencies.</p>
                  ) : (
                    filteredOnlyB.map((dep, idx) => (
                      <div key={`${dep.name}-${dep.source}-${idx}`} className="px-5 py-2.5 flex items-center justify-between gap-3 text-xs font-mono hover:bg-white/[0.02]">
                        <div className="min-w-0">
                          <p className="text-slate-100 truncate">{dep.name}</p>
                          <p className="text-[10px] text-slate-500">{dep.source}</p>
                        </div>
                        <span className="text-cyan-300 shrink-0 text-[11px]">{dep.version}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {filteredShared.length === 0 && filteredOnlyA.length === 0 && filteredOnlyB.length === 0 && (
            <div className="glass-panel rounded-2xl p-8 text-center text-xs font-mono text-slate-500">
              No dependencies match the current filter.
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default CompareDependenciesTab;

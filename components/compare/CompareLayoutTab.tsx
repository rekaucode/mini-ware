/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { RepoSnapshot, ComparisonDiffData, AIComparisonInsight, ModuleFolder } from '../../types';
import { Folder, FolderOpen, FileCode, ChevronRight, ChevronDown, Sparkles, Search } from 'lucide-react';

interface CompareLayoutTabProps {
  snapshotA: RepoSnapshot;
  snapshotB: RepoSnapshot;
  diff: ComparisonDiffData;
  aiInsight: AIComparisonInsight | null;
}

const ModuleExplorerColumn: React.FC<{
  title: string;
  accent: 'violet' | 'cyan';
  modules: ModuleFolder[];
  sharedNames: Set<string>;
  filePaths: string[];
  query: string;
}> = ({ title, accent, modules, sharedNames, filePaths, query }) => {
  const [expanded, setExpanded] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    modules.slice(0, 3).forEach(m => initial.add(m.name));
    return initial;
  });

  const normalizedQuery = query.trim().toLowerCase();

  const filesByModule = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const p of filePaths) {
      if (normalizedQuery && !p.toLowerCase().includes(normalizedQuery)) continue;
      const parts = p.split('/');
      const key = parts.length > 1 ? parts[0] : '(root)';
      const list = map.get(key) || [];
      list.push(p);
      map.set(key, list);
    }
    return map;
  }, [filePaths, normalizedQuery]);

  const visibleModules = useMemo(() => {
    return modules.filter(m => {
      if (!normalizedQuery) return true;
      return (
        m.name.toLowerCase().includes(normalizedQuery) ||
        (filesByModule.get(m.name)?.length || 0) > 0
      );
    });
  }, [modules, normalizedQuery, filesByModule]);

  const toggle = (name: string) => {
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const borderClass = accent === 'violet' ? 'border-violet-500/20' : 'border-cyan-500/20';
  const headerBg = accent === 'violet' ? 'bg-violet-500/5' : 'bg-cyan-500/5';
  const textAccent = accent === 'violet' ? 'text-violet-300' : 'text-cyan-300';
  const badgeUnique =
    accent === 'violet'
      ? 'bg-violet-500/15 text-violet-300 border-violet-500/30'
      : 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30';

  return (
    <div className={`glass-panel rounded-2xl overflow-hidden border ${borderClass}`}>
      <div className={`px-5 py-3 border-b border-white/5 ${headerBg} flex items-center justify-between gap-2`}>
        <h4 className={`text-xs font-mono font-bold uppercase tracking-wider truncate ${textAccent}`}>
          {title}
        </h4>
        <span className="text-[10px] font-mono text-slate-400 shrink-0">
          {visibleModules.length} folders
        </span>
      </div>
      <div className="max-h-[460px] overflow-y-auto divide-y divide-white/5 font-mono text-xs">
        {visibleModules.length === 0 ? (
          <p className="p-6 text-center text-slate-500">No matching modules.</p>
        ) : (
          visibleModules.map(mod => {
            const isShared = sharedNames.has(mod.name.toLowerCase());
            const isOpen = expanded.has(mod.name) || Boolean(normalizedQuery);
            const files = filesByModule.get(mod.name) || mod.sampleFiles;
            const previewFiles = files.slice(0, 20);

            return (
              <div key={mod.name}>
                <button
                  type="button"
                  onClick={() => toggle(mod.name)}
                  className="w-full px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-white/[0.03] transition-colors text-left"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {isOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    )}
                    {isOpen ? (
                      <FolderOpen className={`w-4 h-4 shrink-0 ${textAccent}`} />
                    ) : (
                      <Folder className={`w-4 h-4 shrink-0 ${textAccent}`} />
                    )}
                    <span className="text-slate-100 truncate font-semibold">{mod.path}</span>
                    <span
                      className={`text-[9px] uppercase px-1.5 py-0.5 rounded border shrink-0 ${
                        isShared
                          ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20'
                          : badgeUnique
                      }`}
                    >
                      {isShared ? 'Shared' : 'Unique'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[10px] text-slate-500 hidden sm:inline">
                      {mod.extensions.join(', ')}
                    </span>
                    <span className="text-[11px] text-slate-300 bg-white/5 px-2 py-0.5 rounded">
                      {mod.fileCount}
                    </span>
                  </div>
                </button>
                {isOpen && (
                  <div className="bg-slate-950/50 border-t border-white/5 px-9 py-2 space-y-1">
                    {previewFiles.map(fp => (
                      <div key={fp} className="flex items-center gap-2 text-[11px] text-slate-400 truncate">
                        <FileCode className="w-3 h-3 text-slate-600 shrink-0" />
                        <span className="truncate">{fp}</span>
                      </div>
                    ))}
                    {files.length > previewFiles.length && (
                      <p className="text-[10px] text-slate-600 pt-1">
                        +{files.length - previewFiles.length} more files...
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

const CompareLayoutTab: React.FC<CompareLayoutTabProps> = ({
  snapshotA,
  snapshotB,
  diff,
  aiInsight,
}) => {
  const [query, setQuery] = useState('');

  const sharedNames = useMemo(
    () => new Set(diff.sharedModules.map(m => m.name.toLowerCase())),
    [diff.sharedModules]
  );

  const maxSharedCount = Math.max(
    1,
    ...diff.sharedModules.flatMap(m => [m.countA, m.countB])
  );

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* AI Layout Pattern Comparison */}
      {aiInsight && (
        <div className="glass-panel rounded-2xl p-6 space-y-4 border border-cyan-500/20">
          <div className="flex items-center gap-2 text-cyan-300 font-mono text-xs uppercase tracking-wider font-bold">
            <Sparkles className="w-4 h-4" />
            Architectural Layout Patterns
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl bg-violet-500/5 border border-violet-500/20 p-4">
              <p className="text-[10px] font-mono uppercase tracking-wider text-violet-300 mb-1.5">
                {snapshotA.metadata.repo} Pattern
              </p>
              <p className="text-sm text-slate-200 leading-relaxed">{aiInsight.layoutComparison.patternA}</p>
            </div>
            <div className="rounded-xl bg-cyan-500/5 border border-cyan-500/20 p-4">
              <p className="text-[10px] font-mono uppercase tracking-wider text-cyan-300 mb-1.5">
                {snapshotB.metadata.repo} Pattern
              </p>
              <p className="text-sm text-slate-200 leading-relaxed">{aiInsight.layoutComparison.patternB}</p>
            </div>
          </div>
          {aiInsight.layoutComparison.keyDifferences.length > 0 && (
            <ul className="space-y-1.5 pt-2 border-t border-white/5">
              {aiInsight.layoutComparison.keyDifferences.map((d, i) => (
                <li key={i} className="text-xs md:text-sm text-slate-300 flex items-start gap-2">
                  <span className="text-cyan-400 font-mono">▸</span>
                  <span>{d}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Shared Module Size Comparison */}
      {diff.sharedModules.length > 0 && (
        <div className="glass-panel rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-white">
              Shared Top-Level Directories ({diff.sharedModules.length})
            </h4>
            <div className="flex items-center gap-4 text-[10px] font-mono">
              <span className="text-violet-300">● {snapshotA.metadata.repo}</span>
              <span className="text-cyan-300">● {snapshotB.metadata.repo}</span>
            </div>
          </div>
          <div className="space-y-3">
            {diff.sharedModules.slice(0, 12).map(mod => (
              <div key={mod.name} className="grid grid-cols-1 md:grid-cols-12 items-center gap-2 md:gap-4">
                <div className="md:col-span-3 font-mono text-xs text-slate-200 truncate">
                  {mod.name === '(root)' ? '/ (root)' : `${mod.name}/`}
                </div>
                <div className="md:col-span-9 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-2 bg-slate-900 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-violet-500 rounded-full"
                        style={{ width: `${Math.min(100, (mod.countA / maxSharedCount) * 100)}%` }}
                      />
                    </div>
                    <span className="w-16 text-right text-[11px] font-mono text-violet-300">
                      {mod.countA} files
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-2 bg-slate-900 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-cyan-500 rounded-full"
                        style={{ width: `${Math.min(100, (mod.countB / maxSharedCount) * 100)}%` }}
                      />
                    </div>
                    <span className="w-16 text-right text-[11px] font-mono text-cyan-300">
                      {mod.countB} files
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search bar for Dual Explorer */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-300">
          Side-by-Side Module Explorer
        </h4>
        <div className="relative min-w-[240px]">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search folders or files..."
            className="w-full bg-slate-950/60 border border-white/10 rounded-lg pl-9 pr-3 py-1.5 text-xs font-mono text-white placeholder:text-slate-600 focus:ring-1 focus:ring-cyan-500/50 focus:border-cyan-500/50 outline-none"
          />
        </div>
      </div>

      {/* Dual Interactive Explorers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ModuleExplorerColumn
          title={`${snapshotA.metadata.fullName} (A)`}
          accent="violet"
          modules={snapshotA.modules}
          sharedNames={sharedNames}
          filePaths={snapshotA.fileTree.map(f => f.path)}
          query={query}
        />
        <ModuleExplorerColumn
          title={`${snapshotB.metadata.fullName} (B)`}
          accent="cyan"
          modules={snapshotB.modules}
          sharedNames={sharedNames}
          filePaths={snapshotB.fileTree.map(f => f.path)}
          query={query}
        />
      </div>
    </div>
  );
};

export default CompareLayoutTab;

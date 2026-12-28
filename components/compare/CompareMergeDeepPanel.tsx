/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  MergedBlueprintData,
  MergedDependencyItem,
  AIMergeBlueprint,
} from '../../types';
import {
  Sparkles,
  Loader2,
  AlertTriangle,
  PlugZap,
  GitMerge,
  Milestone,
  ListChecks,
  Check,
  FolderKanban,
  Search,
} from 'lucide-react';

interface CompareMergeDeepPanelProps {
  merged: MergedBlueprintData;
  resolvedDeps: MergedDependencyItem[];
  aiMerge: AIMergeBlueprint | null;
  aiMergeLoading: boolean;
  aiMergeError: string | null;
  onGenerateMergeAI: () => void;
}

type SkillFilter = 'all' | 'A' | 'B' | 'hybrid';
type MergeDepFilter = 'all' | 'review' | 'aligned' | 'A' | 'B';

const CompareMergeDeepPanel: React.FC<CompareMergeDeepPanelProps> = ({
  merged,
  resolvedDeps,
  aiMerge,
  aiMergeLoading,
  aiMergeError,
  onGenerateMergeAI,
}) => {
  const [skillFilter, setSkillFilter] = useState<SkillFilter>('all');
  const [depFilter, setDepFilter] = useState<MergeDepFilter>('all');
  const [depQuery, setDepQuery] = useState('');
  const [checkedItems, setCheckedItems] = useState<Set<number>>(new Set());

  const toggleCheck = (idx: number) => {
    setCheckedItems(prev => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const filteredSkills = useMemo(() => {
    if (!aiMerge) return [];
    if (skillFilter === 'all') return aiMerge.preservedSkills;
    return aiMerge.preservedSkills.filter(s => s.source === skillFilter);
  }, [aiMerge, skillFilter]);

  const filteredDeps = useMemo(() => {
    const q = depQuery.trim().toLowerCase();
    return resolvedDeps.filter(d => {
      if (depFilter === 'review' && d.conflictStatus !== 'review') return false;
      if (depFilter === 'aligned' && d.conflictStatus !== 'aligned') return false;
      if (depFilter === 'A' && d.origin !== 'A') return false;
      if (depFilter === 'B' && d.origin !== 'B') return false;
      if (q && !d.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [resolvedDeps, depFilter, depQuery]);

  return (
    <div className="space-y-5 pt-4 border-t border-white/10 animate-in fade-in duration-200">
      {/* Status / Error Sintesis AI */}
      {aiMergeLoading && (
        <div className="rounded-2xl p-5 bg-slate-950/60 border border-emerald-500/25 flex items-center gap-4">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-400 shrink-0" />
          <div>
            <p className="text-sm font-mono font-bold text-emerald-300 uppercase tracking-wider">
              Menyusun Cetak Biru Penggabungan Lossless...
            </p>
            <p className="text-xs text-slate-400 mt-1">
              Memetakan seluruh skill dari Repo A &amp; B, kapabilitas hybrid baru, jembatan integrasi, serta resolusi konflik tanpa menghapus fitur.
            </p>
          </div>
        </div>
      )}

      {aiMergeError && (
        <div className="rounded-2xl p-4 bg-slate-950/60 border border-amber-500/30 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3 text-amber-300">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-mono font-bold">Sintesis AI Belum Tersedia</p>
              <p className="text-xs text-amber-200/80 mt-0.5">{aiMergeError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onGenerateMergeAI}
            className="px-3 py-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-200 text-xs font-mono"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {!aiMerge && !aiMergeLoading && !aiMergeError && (
        <div className="rounded-2xl p-5 bg-slate-950/50 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-mono font-bold text-white">Cetak Biru AI Belum Dibuat</p>
            <p className="text-xs text-slate-400 mt-0.5">
              Opsional: minta AI menyusun visi arsitektur, matriks skill hybrid, jembatan integrasi, roadmap, dan checklist verifikasi.
            </p>
          </div>
          <button
            type="button"
            onClick={onGenerateMergeAI}
            className="px-4 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-100 border border-emerald-500/40 font-mono text-xs font-bold uppercase tracking-wider flex items-center gap-2 shrink-0"
          >
            <Sparkles className="w-4 h-4" /> Buat Cetak Biru AI
          </button>
        </div>
      )}

      {/* Hasil Cetak Biru AI */}
      {aiMerge && !aiMergeLoading && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl p-5 bg-slate-950/60 space-y-2 border border-white/10">
              <p className="text-[11px] font-mono uppercase tracking-wider text-emerald-300 font-bold">
                Visi Sistem Terpadu
              </p>
              <p className="text-sm text-slate-200 leading-relaxed">{aiMerge.visionStatement}</p>
            </div>
            <div className="rounded-2xl p-5 bg-slate-950/60 space-y-2 border border-white/10">
              <p className="text-[11px] font-mono uppercase tracking-wider text-cyan-300 font-bold">
                Strategi Arsitektur
              </p>
              <p className="text-sm text-slate-200 leading-relaxed">{aiMerge.architectureStrategy}</p>
            </div>
          </div>

          {aiMerge.preservedSkills.length > 0 && (
            <div className="rounded-2xl p-5 bg-slate-950/50 border border-white/10 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h4 className="text-xs font-mono font-bold text-white uppercase tracking-wider flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-emerald-400" />
                  Matriks Skill Terpadu (Tanpa Pengurangan)
                </h4>
                <div className="flex flex-wrap gap-1.5">
                  {([
                    { id: 'all', label: `Semua (${aiMerge.preservedSkills.length})` },
                    { id: 'A', label: `Dari A (${aiMerge.preservedSkills.filter(s => s.source === 'A').length})` },
                    { id: 'B', label: `Dari B (${aiMerge.preservedSkills.filter(s => s.source === 'B').length})` },
                    { id: 'hybrid', label: `Hybrid (${aiMerge.preservedSkills.filter(s => s.source === 'hybrid').length})` },
                  ] as { id: SkillFilter; label: string }[]).map(f => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setSkillFilter(f.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border transition-colors ${
                        skillFilter === f.id
                          ? 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40'
                          : 'bg-white/5 text-slate-400 border-transparent hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredSkills.map((skill, idx) => (
                  <div
                    key={idx}
                    className={`rounded-xl p-4 border space-y-2 ${
                      skill.source === 'A'
                        ? 'bg-violet-500/[0.05] border-violet-500/25'
                        : skill.source === 'B'
                          ? 'bg-cyan-500/[0.05] border-cyan-500/25'
                          : 'bg-emerald-500/[0.07] border-emerald-500/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-[10px] font-mono uppercase font-bold px-2 py-0.5 rounded border ${
                          skill.source === 'A'
                            ? 'bg-violet-500/20 text-violet-200 border-violet-500/30'
                            : skill.source === 'B'
                              ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/30'
                              : 'bg-emerald-500/20 text-emerald-200 border-emerald-500/30'
                        }`}
                      >
                        {skill.source === 'hybrid' ? 'HYBRID' : `DARI ${skill.source}`}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400 truncate">{skill.category}</span>
                    </div>
                    <h5 className="text-sm font-bold text-white">{skill.name}</h5>
                    <p className="text-xs text-slate-300 leading-relaxed">{skill.description}</p>
                    <div className="pt-2 border-t border-white/5 space-y-1">
                      <p className="text-[10px] font-mono text-slate-400 truncate">
                        lokasi: <span className="text-slate-200">{skill.modulePath}</span>
                      </p>
                      <p className="text-[11px] text-slate-400">{skill.integrationNote}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {aiMerge.integrationBridges.length > 0 && (
              <div className="rounded-2xl p-5 bg-slate-950/50 border border-white/10 space-y-3">
                <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-amber-300 flex items-center gap-2">
                  <PlugZap className="w-4 h-4" />
                  Jembatan Integrasi (Adapter &amp; Bridge)
                </h4>
                <div className="space-y-2.5">
                  {aiMerge.integrationBridges.map((br, i) => (
                    <div key={i} className="rounded-xl bg-slate-950/80 border border-amber-500/20 p-3.5 space-y-1">
                      <p className="text-xs font-mono font-bold text-white">{br.name}</p>
                      <p className="text-[11px] font-mono text-amber-300/90">{br.connects}</p>
                      <p className="text-xs text-slate-300 leading-relaxed">{br.mechanism}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {aiMerge.conflictResolutions.length > 0 && (
              <div className="rounded-2xl p-5 bg-slate-950/50 border border-white/10 space-y-3">
                <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-2">
                  <GitMerge className="w-4 h-4" />
                  Resolusi Konflik Tanpa Menghapus Fitur
                </h4>
                <div className="space-y-2.5">
                  {aiMerge.conflictResolutions.map((c, i) => (
                    <div key={i} className="rounded-xl bg-slate-950/80 border border-emerald-500/20 p-3.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-mono font-bold text-white">{c.topic}</p>
                        <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                          {c.preservesAll ? '100% UTUH' : 'ADAPTASI'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400">{c.issue}</p>
                      <p className="text-xs text-emerald-200/90 leading-relaxed">{c.resolution}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {aiMerge.roadmapSteps.length > 0 && (
              <div className="lg:col-span-7 rounded-2xl p-5 bg-slate-950/50 border border-white/10 space-y-4">
                <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-2">
                  <Milestone className="w-4 h-4" />
                  Tahapan Eksekusi Penggabungan
                </h4>
                <div className="space-y-3">
                  {aiMerge.roadmapSteps.map((st, idx) => (
                    <div key={idx} className="rounded-xl bg-slate-950/80 border border-white/10 p-4 space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-200 border border-cyan-500/30 text-[10px] font-mono font-bold uppercase">
                          {st.phase}
                        </span>
                        <h5 className="text-sm font-bold text-white">{st.title}</h5>
                      </div>
                      <ul className="space-y-1">
                        {st.tasks.map((task, ti) => (
                          <li key={ti} className="text-xs text-slate-300 flex items-start gap-2">
                            <span className="text-cyan-400 font-mono">▸</span>
                            <span>{task}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {aiMerge.verificationChecklist.length > 0 && (
              <div className="lg:col-span-5 rounded-2xl p-5 bg-slate-950/50 border border-white/10 space-y-4">
                <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-2">
                  <ListChecks className="w-4 h-4" />
                  Checklist Verifikasi 100% Fitur
                </h4>
                <div className="space-y-2">
                  {aiMerge.verificationChecklist.map((item, idx) => {
                    const done = checkedItems.has(idx);
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => toggleCheck(idx)}
                        className={`w-full text-left rounded-xl p-3 border text-xs flex items-start gap-2.5 transition-colors ${
                          done
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200 line-through opacity-80'
                            : 'bg-slate-950/80 border-white/10 text-slate-300 hover:border-emerald-500/30'
                        }`}
                      >
                        <span
                          className={`mt-0.5 w-4 h-4 rounded border shrink-0 flex items-center justify-center ${
                            done
                              ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                              : 'border-white/25'
                          }`}
                        >
                          {done && <Check className="w-3 h-3" />}
                        </span>
                        <span className="leading-relaxed">{item}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Struktur Folder Terpadu */}
      <div className="rounded-2xl overflow-hidden bg-slate-950/50 border border-white/10">
        <div className="px-5 py-3 border-b border-white/5 flex items-center justify-between gap-2">
          <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-white flex items-center gap-2">
            <FolderKanban className="w-4 h-4 text-violet-400" />
            Struktur Folder Terpadu (100% Modul Dipertahankan)
          </h4>
          <span className="text-[10px] font-mono text-slate-400">
            {merged.moduleCollisionCount} nama folder sama (diatur otomatis)
          </span>
        </div>
        <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
          <table className="w-full text-left border-collapse font-mono text-xs">
            <thead className="sticky top-0 bg-slate-950/95 border-b border-white/10 text-[10px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="py-2.5 px-5">Path</th>
                <th className="py-2.5 px-3">Asal</th>
                <th className="py-2.5 px-3">File (A / B)</th>
                <th className="py-2.5 px-5">Strategi Penggabungan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {merged.mergedModules.map(m => (
                <tr key={m.name} className="hover:bg-white/[0.02]">
                  <td className="py-2.5 px-5 text-white font-semibold">{m.targetPath}</td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`text-[10px] uppercase px-2 py-0.5 rounded border ${
                        m.origin === 'merged'
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : m.origin === 'A'
                            ? 'bg-violet-500/15 text-violet-300 border-violet-500/30'
                            : 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
                      }`}
                    >
                      {m.origin === 'merged' ? 'GABUNG' : m.origin}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-slate-300">
                    {m.fileCountA} / {m.fileCountB}
                  </td>
                  <td className="py-2.5 px-5 text-slate-400 font-sans text-xs">{m.collisionStrategy}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Daftar Lengkap Dependensi Gabungan */}
      {resolvedDeps.length > 0 && (
        <div className="rounded-2xl overflow-hidden bg-slate-950/50 border border-white/10">
          <div className="px-5 py-3 border-b border-white/5 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-white mr-2">
                Gabungan Dependensi ({resolvedDeps.length})
              </h4>
              {([
                { id: 'all', label: 'Semua' },
                { id: 'review', label: `Perlu Tinjau (${resolvedDeps.filter(d => d.conflictStatus === 'review').length})` },
                { id: 'aligned', label: `Diselaraskan (${resolvedDeps.filter(d => d.conflictStatus === 'aligned').length})` },
                { id: 'A', label: 'Hanya A' },
                { id: 'B', label: 'Hanya B' },
              ] as { id: MergeDepFilter; label: string }[]).map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDepFilter(tab.id)}
                  className={`px-2 py-1 rounded text-[10px] font-mono border transition-colors ${
                    depFilter === tab.id
                      ? 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40'
                      : 'bg-white/5 text-slate-400 border-transparent hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="relative min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={depQuery}
                onChange={e => setDepQuery(e.target.value)}
                placeholder="Cari paket..."
                className="w-full bg-slate-950/60 border border-white/10 rounded-lg pl-8 pr-3 py-1.5 text-xs font-mono text-white placeholder:text-slate-600 outline-none focus:ring-1 focus:ring-emerald-500/50"
              />
            </div>
          </div>
          <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
            <table className="w-full text-left border-collapse font-mono text-xs">
              <thead className="sticky top-0 bg-slate-950/95 border-b border-white/10 text-[10px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="py-2.5 px-5">Paket</th>
                  <th className="py-2.5 px-3">Versi Terpilih</th>
                  <th className="py-2.5 px-3">Asal</th>
                  <th className="py-2.5 px-5">Catatan Resolusi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredDeps.map((d, idx) => (
                  <tr
                    key={`${d.name}-${d.source}-${idx}`}
                    className={
                      d.conflictStatus === 'review'
                        ? 'bg-amber-500/[0.06]'
                        : d.conflictStatus === 'aligned'
                          ? 'bg-emerald-500/[0.03]'
                          : 'hover:bg-white/[0.02]'
                    }
                  >
                    <td className="py-2 px-5 text-slate-100 font-semibold">{d.name}</td>
                    <td className="py-2 px-3 text-emerald-300">
                      {d.version}
                      {d.altVersion && <span className="ml-1.5 text-[10px] text-amber-300">(alt: {d.altVersion})</span>}
                    </td>
                    <td className="py-2 px-3">
                      <span
                        className={`text-[10px] uppercase px-1.5 py-0.5 rounded border ${
                          d.origin === 'A'
                            ? 'bg-violet-500/15 text-violet-300 border-violet-500/30'
                            : d.origin === 'B'
                              ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
                              : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        }`}
                      >
                        {d.origin === 'shared' ? 'A+B' : d.origin}
                      </span>
                    </td>
                    <td className="py-2 px-5 text-slate-400 font-sans text-xs">{d.resolutionNote}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default CompareMergeDeepPanel;

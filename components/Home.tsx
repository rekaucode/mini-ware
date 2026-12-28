/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { ViewMode } from '../types';
import { GitBranch, GitCompareArrows, FileText, Link, BrainCircuit, Image, Sparkles, ArrowRight } from 'lucide-react';

interface HomeProps {
  onNavigate: (mode: ViewMode) => void;
}

const Home: React.FC<HomeProps> = ({ onNavigate }) => {
  return (
    <div className="max-w-4xl mx-auto space-y-20 mb-20">
      {/* Bagian Hero */}
      <div className="text-center space-y-6 pt-12 animate-in fade-in slide-in-from-bottom-4 duration-1000">
        <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/5 border border-white/10 text-sm font-mono text-slate-300 mb-2">
          <Sparkles className="w-4 h-4 text-fuchsia-400" />
          <span>Didukung Analisis Arsitektur &amp; Penggabungan Lossless</span>
        </div>

        <h1 className="text-6xl md:text-7xl font-extrabold tracking-tight text-transparent bg-clip-text bg-gradient-to-b from-white via-slate-200 to-slate-500 font-sans leading-tight">
          Link 2 Ink
        </h1>

        <p className="text-slate-400 text-xl font-light max-w-2xl mx-auto leading-relaxed">
          Ubah tautan repositori dan artikel menjadi diagram profesional, perbandingan mendalam, serta penggabungan dua repositori tanpa kehilangan fitur.
        </p>

        {/* Pilihan Fitur Utama */}
        <div className="flex flex-col items-center gap-6 pt-8 w-full max-w-[480px] mx-auto">
          {/* Diagram Repo */}
          <div className="w-full flex items-center gap-4 group relative">
            <div className="hidden md:flex flex-col items-end w-44 shrink-0 absolute -left-48 top-1/2 -translate-y-1/2">
              <span className="text-xs font-mono text-violet-400 uppercase tracking-wider mb-1 text-right">Satu Repo GitHub</span>
              <ArrowRight className="w-5 h-5 text-violet-500" />
            </div>

            <button
              onClick={() => onNavigate(ViewMode.REPO_ANALYZER)}
              className="w-full glass-panel p-5 rounded-2xl hover:bg-white/10 transition-all border border-white/5 hover:border-violet-500/50 text-left group-hover:translate-x-1 group-hover:shadow-neon-violet relative overflow-hidden"
            >
              <div className="absolute right-0 top-0 p-3 opacity-10 group-hover:opacity-20 transition-opacity">
                <GitBranch className="w-24 h-24 -rotate-12" />
              </div>
              <div className="flex items-center gap-5 relative z-10">
                <div className="p-3.5 bg-violet-500/20 rounded-xl text-violet-300 border border-violet-500/20 group-hover:bg-violet-500 group-hover:text-white transition-colors">
                  <GitBranch className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-white group-hover:text-violet-200 transition-colors">Analisis Repo GitHub</h3>
                  <p className="text-xs text-slate-400 font-mono mt-1 group-hover:text-slate-300">Diagram Alur Data 2D &amp; 3D</p>
                </div>
              </div>
            </button>
          </div>

          {/* Bandingkan & Gabungkan 2 Repo */}
          <div className="w-full flex items-center gap-4 group relative">
            <div className="hidden md:flex flex-col items-end w-44 shrink-0 absolute -left-48 top-1/2 -translate-y-1/2">
              <span className="text-xs font-mono text-cyan-400 uppercase tracking-wider mb-1 text-right">Dua Repo GitHub</span>
              <ArrowRight className="w-5 h-5 text-cyan-500" />
            </div>

            <button
              onClick={() => onNavigate(ViewMode.REPO_COMPARE)}
              className="w-full glass-panel p-5 rounded-2xl hover:bg-white/10 transition-all border border-white/5 hover:border-cyan-500/50 text-left group-hover:translate-x-1 relative overflow-hidden"
            >
              <div className="absolute right-0 top-0 p-3 opacity-10 group-hover:opacity-20 transition-opacity">
                <GitCompareArrows className="w-24 h-24 -rotate-12" />
              </div>
              <div className="flex items-center gap-5 relative z-10">
                <div className="p-3.5 bg-cyan-500/20 rounded-xl text-cyan-300 border border-cyan-500/20 group-hover:bg-cyan-500 group-hover:text-white transition-colors">
                  <GitCompareArrows className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-white group-hover:text-cyan-200 transition-colors">Bandingkan &amp; Gabungkan</h3>
                  <p className="text-xs text-slate-400 font-mono mt-1 group-hover:text-slate-300">Stack, Dependensi, Merge &amp; Skrip</p>
                </div>
              </div>
            </button>
          </div>

          {/* Artikel Web */}
          <div className="w-full flex items-center gap-4 group relative">
            <div className="hidden md:flex flex-col items-end w-44 shrink-0 absolute -left-48 top-1/2 -translate-y-1/2">
              <span className="text-xs font-mono text-emerald-400 uppercase tracking-wider mb-1 text-right">Tautan Web Lain</span>
              <ArrowRight className="w-5 h-5 text-emerald-500" />
            </div>

            <button
              onClick={() => onNavigate(ViewMode.ARTICLE_INFOGRAPHIC)}
              className="w-full glass-panel p-5 rounded-2xl hover:bg-white/10 transition-all border border-white/5 hover:border-emerald-500/50 text-left group-hover:translate-x-1 group-hover:shadow-neon-emerald relative overflow-hidden"
            >
              <div className="absolute right-0 top-0 p-3 opacity-10 group-hover:opacity-20 transition-opacity">
                <FileText className="w-24 h-24 -rotate-12" />
              </div>
              <div className="flex items-center gap-5 relative z-10">
                <div className="p-3.5 bg-emerald-500/20 rounded-xl text-emerald-300 border border-emerald-500/20 group-hover:bg-emerald-500 group-hover:text-white transition-colors">
                  <FileText className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-white group-hover:text-emerald-200 transition-colors">Sketsa Artikel Web</h3>
                  <p className="text-xs text-slate-400 font-mono mt-1 group-hover:text-slate-300">Infografis Ringkasan</p>
                </div>
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* Panduan 3 Langkah */}
      <div className="relative pt-8 animate-in fade-in slide-in-from-bottom-8 duration-1000 delay-300 border-t border-white/5">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-4 relative pt-10">
          <div className="flex flex-col items-center text-center space-y-4 group">
            <div className="w-12 h-12 rounded-xl bg-slate-900/50 border border-white/10 flex items-center justify-center shadow-glass-lg group-hover:border-violet-500/50 transition-colors">
              <Link className="w-5 h-5 text-slate-300 group-hover:text-violet-300 transition-colors" />
            </div>
            <div>
              <h3 className="text-white font-bold text-sm font-mono uppercase tracking-wider mb-1">
                1. Tempel Tautan
              </h3>
              <p className="text-slate-500 text-xs leading-relaxed max-w-[220px] mx-auto">
                Dukung repo publik maupun privat (dengan Token GitHub).
              </p>
            </div>
          </div>

          <div className="flex flex-col items-center text-center space-y-4 group">
            <div className="w-12 h-12 rounded-xl bg-slate-900/50 border border-fuchsia-500/30 flex items-center justify-center shadow-neon-violet">
              <BrainCircuit className="w-5 h-5 text-fuchsia-300" />
            </div>
            <div>
              <h3 className="text-white font-bold text-sm font-mono uppercase tracking-wider mb-1">
                2. Analisis &amp; Padukan
              </h3>
              <p className="text-slate-500 text-xs leading-relaxed max-w-[220px] mx-auto">
                Peta struktur, dependensi, resolusi konflik &amp; merge 100%.
              </p>
            </div>
          </div>

          <div className="flex flex-col items-center text-center space-y-4 group">
            <div className="w-12 h-12 rounded-xl bg-slate-900/50 border border-white/10 flex items-center justify-center shadow-glass-lg group-hover:border-emerald-500/50 transition-colors">
              <Image className="w-5 h-5 text-slate-300 group-hover:text-emerald-300 transition-colors" />
            </div>
            <div>
              <h3 className="text-white font-bold text-sm font-mono uppercase tracking-wider mb-1">
                3. Ekspor &amp; Jalankan
              </h3>
              <p className="text-slate-500 text-xs leading-relaxed max-w-[220px] mx-auto">
                Unduh skrip clone-merge, manifest, laporan, atau PNG.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Home;
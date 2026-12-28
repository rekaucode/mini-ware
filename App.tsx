/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import RepoAnalyzer from './components/RepoAnalyzer';
import RepoCompare from './components/RepoCompare';
import ArticleToInfographic from './components/ArticleToInfographic';
import Home from './components/Home';
import IntroAnimation from './components/IntroAnimation';
import ApiKeyModal from './components/ApiKeyModal';
import GitHubSettingsModal from './components/GitHubSettingsModal';
import { ViewMode, RepoHistoryItem, ArticleHistoryItem, ComparisonHistoryItem } from './types';
import {
  loadRepoHistory,
  saveRepoHistory,
  loadCompareHistory,
  saveCompareHistory,
  loadArticleHistory,
  saveArticleHistory,
  getGitHubToken,
  subscribeRateLimit,
  GitHubRateLimitInfo,
} from './services/storageService';
import {
  PenTool,
  GitBranch,
  GitCompareArrows,
  FileText,
  Home as HomeIcon,
  CreditCard,
  Settings,
  KeyRound,
} from 'lucide-react';

const App: React.FC = () => {
  const [currentView, setCurrentView] = useState<ViewMode>(ViewMode.HOME);
  const [showIntro, setShowIntro] = useState(true);
  const [hasApiKey, setHasApiKey] = useState<boolean>(false);
  const [checkingKey, setCheckingKey] = useState<boolean>(true);
  const [showGitHubSettings, setShowGitHubSettings] = useState(false);
  const [hasGitHubToken, setHasGitHubToken] = useState<boolean>(() => Boolean(getGitHubToken().token));
  const [rateLimit, setRateLimit] = useState<GitHubRateLimitInfo | null>(null);

  // Riwayat tersimpan permanen di localStorage
  const [repoHistory, setRepoHistory] = useState<RepoHistoryItem[]>(() => loadRepoHistory());
  const [compareHistory, setCompareHistory] = useState<ComparisonHistoryItem[]>(() => loadCompareHistory());
  const [articleHistory, setArticleHistory] = useState<ArticleHistoryItem[]>(() => loadArticleHistory());

  useEffect(() => {
    setHasApiKey(true);
    setCheckingKey(false);
    return subscribeRateLimit(info => setRateLimit(info));
  }, []);

  useEffect(() => {
    saveRepoHistory(repoHistory);
  }, [repoHistory]);

  useEffect(() => {
    saveCompareHistory(compareHistory);
  }, [compareHistory]);

  useEffect(() => {
    saveArticleHistory(articleHistory);
  }, [articleHistory]);

  const handleIntroComplete = () => {
    setShowIntro(false);
  };

  const handleNavigate = (mode: ViewMode) => {
    setCurrentView(mode);
  };

  const handleAddRepoHistory = (item: RepoHistoryItem) => {
    setRepoHistory(prev => [item, ...prev]);
  };

  const handleDeleteRepoHistory = (id: string) => {
    setRepoHistory(prev => prev.filter(item => item.id !== id));
  };

  const handleClearRepoHistory = () => {
    setRepoHistory([]);
  };

  const handleAddCompareHistory = (item: ComparisonHistoryItem) => {
    setCompareHistory(prev => [
      item,
      ...prev.filter(x => x.id !== item.id),
    ]);
  };

  const handleUpdateCompareHistory = (id: string, patch: Partial<ComparisonHistoryItem>) => {
    setCompareHistory(prev =>
      prev.map(item => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const handleDeleteCompareHistory = (id: string) => {
    setCompareHistory(prev => prev.filter(item => item.id !== id));
  };

  const handleClearCompareHistory = () => {
    setCompareHistory([]);
  };

  const handleAddArticleHistory = (item: ArticleHistoryItem) => {
    setArticleHistory(prev => [item, ...prev]);
  };

  const handleDeleteArticleHistory = (id: string) => {
    setArticleHistory(prev => prev.filter(item => item.id !== id));
  };

  const handleClearArticleHistory = () => {
    setArticleHistory([]);
  };

  if (checkingKey) {
    return <div className="min-h-screen bg-slate-950" />;
  }

  return (
    <div className="min-h-screen flex flex-col">
      {!hasApiKey && <ApiKeyModal onKeySelected={() => setHasApiKey(true)} />}

      {showGitHubSettings && (
        <GitHubSettingsModal
          onClose={() => setShowGitHubSettings(false)}
          onTokenChange={() => setHasGitHubToken(Boolean(getGitHubToken().token))}
        />
      )}

      {showIntro && <IntroAnimation onComplete={handleIntroComplete} />}

      <header className="sticky top-4 z-50 mx-auto w-[calc(100%-1rem)] md:w-[calc(100%-2rem)] max-w-[1400px]">
        <div className="glass-panel rounded-2xl px-4 md:px-6 py-3 md:py-4 flex justify-between items-center gap-3">
          <button
            onClick={() => setCurrentView(ViewMode.HOME)}
            className="flex items-center gap-3 md:gap-4 group transition-opacity hover:opacity-80"
          >
            <div className="relative flex h-9 w-9 md:h-11 md:w-11 items-center justify-center rounded-xl bg-slate-900/50 border border-white/10 shadow-inner group-hover:border-violet-500/50 transition-colors">
              <PenTool className="w-5 h-5 md:w-6 md:h-6 text-white" />
            </div>
            <div className="text-left">
              <h1 className="text-lg md:text-xl font-extrabold text-white tracking-tight font-sans flex items-center gap-2">
                Link2Ink <span className="px-2 py-0.5 rounded-md bg-white/5 text-[10px] font-mono text-slate-400 border border-white/5 hidden sm:inline-block">Studio</span>
              </h1>
              <p className="text-xs font-mono text-slate-400 tracking-wider uppercase hidden sm:block">
                Platform Intelijen Visual
              </p>
            </div>
          </button>

          <div className="flex items-center gap-2 md:gap-3">
            {hasApiKey && (
              <div
                className="hidden lg:flex items-center gap-1.5 px-3 py-1 bg-emerald-500/5 border border-emerald-500/15 rounded-full text-[10px] font-bold text-emerald-400 font-mono uppercase tracking-widest"
                title="Akses API AI aktif di server"
              >
                <CreditCard className="w-3 h-3" /> API Aktif
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGitHubSettings(true)}
              className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-mono transition-all ${
                hasGitHubToken
                  ? 'bg-cyan-500/15 border-cyan-500/35 text-cyan-200 hover:bg-cyan-500/25'
                  : 'bg-slate-900/50 border-white/10 text-slate-300 hover:text-white hover:border-cyan-500/40'
              }`}
              title="Pengaturan Token GitHub & Cache Snapshot"
            >
              {hasGitHubToken ? (
                <KeyRound className="w-4 h-4 text-cyan-300" />
              ) : (
                <Settings className="w-4 h-4" />
              )}
              <span className="hidden sm:inline">
                {hasGitHubToken
                  ? rateLimit
                    ? `GitHub (${rateLimit.remaining.toLocaleString('id-ID')})`
                    : 'Token Aktif'
                  : rateLimit
                    ? `GitHub (${rateLimit.remaining}/${rateLimit.limit})`
                    : 'Pengaturan GitHub'}
              </span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col">
        {currentView !== ViewMode.HOME && (
          <div className="flex justify-center mb-8 md:mb-10 animate-in fade-in slide-in-from-top-4 sticky top-24 z-40">
            <div className="glass-panel p-1 md:p-1.5 rounded-full flex relative shadow-2xl">
              <button
                onClick={() => setCurrentView(ViewMode.HOME)}
                className="relative flex items-center gap-2 px-3 md:px-4 py-2 md:py-2.5 rounded-full font-medium text-sm transition-all duration-300 font-mono text-slate-500 hover:text-slate-300 hover:bg-white/5"
                title="Beranda"
                aria-label="Beranda"
              >
                <HomeIcon className="w-4 h-4" />
              </button>
              <div className="w-px h-6 bg-white/10 my-auto mx-1"></div>
              <button
                onClick={() => setCurrentView(ViewMode.REPO_ANALYZER)}
                className={`relative flex items-center gap-2 px-4 md:px-6 py-2 md:py-2.5 rounded-full font-medium text-sm transition-all duration-300 font-mono ${
                  currentView === ViewMode.REPO_ANALYZER
                    ? 'text-white bg-white/10 shadow-glass-inset border border-white/10'
                    : 'text-slate-500 hover:text-slate-300'
                }`}
              >
                <GitBranch className="w-4 h-4" />
                <span className="hidden sm:inline">Diagram Repo</span>
              </button>
              <button
                onClick={() => setCurrentView(ViewMode.REPO_COMPARE)}
                className={`relative flex items-center gap-2 px-4 md:px-6 py-2 md:py-2.5 rounded-full font-medium text-sm transition-all duration-300 font-mono ${
                  currentView === ViewMode.REPO_COMPARE
                    ? 'text-cyan-100 bg-cyan-500/10 shadow-glass-inset border border-cyan-500/20'
                    : 'text-slate-500 hover:text-slate-300'
                }`}
              >
                <GitCompareArrows className="w-4 h-4" />
                <span className="hidden sm:inline">Bandingkan &amp; Gabung</span>
              </button>
              <button
                onClick={() => setCurrentView(ViewMode.ARTICLE_INFOGRAPHIC)}
                className={`relative flex items-center gap-2 px-4 md:px-6 py-2 md:py-2.5 rounded-full font-medium text-sm transition-all duration-300 font-mono ${
                  currentView === ViewMode.ARTICLE_INFOGRAPHIC
                    ? 'text-emerald-100 bg-emerald-500/10 shadow-glass-inset border border-emerald-500/20'
                    : 'text-slate-500 hover:text-slate-300'
                }`}
              >
                <FileText className="w-4 h-4" />
                <span className="hidden sm:inline">Sketsa Artikel</span>
              </button>
            </div>
          </div>
        )}

        <div className="flex-1">
          {currentView === ViewMode.HOME && <Home onNavigate={handleNavigate} />}
          {currentView === ViewMode.REPO_ANALYZER && (
            <div className="animate-in fade-in-30 slide-in-from-bottom-4 duration-500 ease-out">
              <RepoAnalyzer
                onNavigate={handleNavigate}
                history={repoHistory}
                onAddToHistory={handleAddRepoHistory}
                onDeleteHistory={handleDeleteRepoHistory}
                onClearHistory={handleClearRepoHistory}
              />
            </div>
          )}
          {currentView === ViewMode.REPO_COMPARE && (
            <div className="animate-in fade-in-30 slide-in-from-bottom-4 duration-500 ease-out">
              <RepoCompare
                history={compareHistory}
                onAddToHistory={handleAddCompareHistory}
                onUpdateHistory={handleUpdateCompareHistory}
                onDeleteHistory={handleDeleteCompareHistory}
                onClearHistory={handleClearCompareHistory}
                onOpenGitHubSettings={() => setShowGitHubSettings(true)}
                hasGitHubToken={hasGitHubToken}
              />
            </div>
          )}
          {currentView === ViewMode.ARTICLE_INFOGRAPHIC && (
            <div className="animate-in fade-in-30 slide-in-from-bottom-4 duration-500 ease-out">
              <ArticleToInfographic
                history={articleHistory}
                onAddToHistory={handleAddArticleHistory}
                onDeleteHistory={handleDeleteArticleHistory}
                onClearHistory={handleClearArticleHistory}
              />
            </div>
          )}
        </div>
      </main>

      <footer className="py-6 mt-auto border-t border-white/5">
        <div className="max-w-7xl mx-auto text-center px-4">
          <p className="text-xs font-mono text-slate-600">
            <span className="text-violet-500/70">link</span>:<span className="text-emerald-500/70">ink</span>$ Riwayat tersimpan lokal di browser Anda
          </p>
        </div>
      </footer>
    </div>
  );
};

export default App;

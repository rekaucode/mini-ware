/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  RepoSnapshot,
  RepoHistoryItem,
  ComparisonHistoryItem,
  ArticleHistoryItem,
} from '../types';

const KEYS = {
  GH_TOKEN_LOCAL: 'link2ink_gh_token_local',
  GH_TOKEN_SESSION: 'link2ink_gh_token_session',
  SNAPSHOT_CACHE: 'link2ink_repo_snapshot_cache_v1',
  REPO_HISTORY: 'link2ink_repo_history_v1',
  COMPARE_HISTORY: 'link2ink_compare_history_v1',
  ARTICLE_HISTORY: 'link2ink_article_history_v1',
};

const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const MAX_CACHED_SNAPSHOTS = 12;
const MAX_COMPARE_HISTORY = 15;
const MAX_IMAGE_HISTORY = 8;

export interface GitHubRateLimitInfo {
  limit: number;
  remaining: number;
  resetAt: number; // unix ms
  updatedAt: number;
}

type RateLimitListener = (info: GitHubRateLimitInfo) => void;
const rateLimitListeners = new Set<RateLimitListener>();
let lastRateLimit: GitHubRateLimitInfo | null = null;

export function subscribeRateLimit(listener: RateLimitListener): () => void {
  rateLimitListeners.add(listener);
  if (lastRateLimit) listener(lastRateLimit);
  return () => {
    rateLimitListeners.delete(listener);
  };
}

export function getLastRateLimit(): GitHubRateLimitInfo | null {
  return lastRateLimit;
}

export function updateRateLimit(info: GitHubRateLimitInfo): void {
  lastRateLimit = info;
  rateLimitListeners.forEach(fn => fn(info));
}

// --- GitHub Token Management ---

export function getGitHubToken(): { token: string; persist: boolean } {
  try {
    const sessionToken = sessionStorage.getItem(KEYS.GH_TOKEN_SESSION);
    if (sessionToken) return { token: sessionToken, persist: false };
    const localToken = localStorage.getItem(KEYS.GH_TOKEN_LOCAL);
    if (localToken) return { token: localToken, persist: true };
  } catch {
    // Ignore storage access errors
  }
  return { token: '', persist: false };
}

export function saveGitHubToken(token: string, persist: boolean): void {
  const clean = token.trim();
  try {
    sessionStorage.removeItem(KEYS.GH_TOKEN_SESSION);
    localStorage.removeItem(KEYS.GH_TOKEN_LOCAL);
    if (!clean) return;
    if (persist) {
      localStorage.setItem(KEYS.GH_TOKEN_LOCAL, clean);
    } else {
      sessionStorage.setItem(KEYS.GH_TOKEN_SESSION, clean);
    }
  } catch {
    // Ignore storage quota / security errors
  }
}

export function clearGitHubToken(): void {
  try {
    sessionStorage.removeItem(KEYS.GH_TOKEN_SESSION);
    localStorage.removeItem(KEYS.GH_TOKEN_LOCAL);
  } catch {
    // Ignore
  }
}

// --- Repo Snapshot Cache ---

interface CachedSnapshotEntry {
  key: string;
  cachedAt: number;
  snapshot: RepoSnapshot;
}

function readSnapshotCacheMap(): Record<string, CachedSnapshotEntry> {
  try {
    const raw = localStorage.getItem(KEYS.SNAPSHOT_CACHE);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeSnapshotCacheMap(map: Record<string, CachedSnapshotEntry>): void {
  try {
    localStorage.setItem(KEYS.SNAPSHOT_CACHE, JSON.stringify(map));
  } catch {
    // Quota exceeded: drop oldest half and retry once
    const entries = Object.entries(map).sort((a, b) => b[1].cachedAt - a[1].cachedAt);
    const trimmed = Object.fromEntries(entries.slice(0, Math.max(1, Math.floor(entries.length / 2))));
    try {
      localStorage.setItem(KEYS.SNAPSHOT_CACHE, JSON.stringify(trimmed));
    } catch {
      // Give up silently
    }
  }
}

export function getCachedSnapshot(owner: string, repo: string): RepoSnapshot | null {
  const key = `${owner.toLowerCase()}/${repo.toLowerCase()}`;
  const map = readSnapshotCacheMap();
  const entry = map[key];
  if (!entry) return null;
  if (Date.now() - entry.cachedAt > CACHE_TTL_MS) {
    delete map[key];
    writeSnapshotCacheMap(map);
    return null;
  }
  return entry.snapshot;
}

export function setCachedSnapshot(owner: string, repo: string, snapshot: RepoSnapshot): void {
  const key = `${owner.toLowerCase()}/${repo.toLowerCase()}`;
  const map = readSnapshotCacheMap();
  map[key] = { key, cachedAt: Date.now(), snapshot };

  const entries = Object.entries(map).sort((a, b) => b[1].cachedAt - a[1].cachedAt);
  const pruned = Object.fromEntries(entries.slice(0, MAX_CACHED_SNAPSHOTS));
  writeSnapshotCacheMap(pruned);
}

export function getSnapshotCacheCount(): number {
  const map = readSnapshotCacheMap();
  const now = Date.now();
  return Object.values(map).filter(e => now - e.cachedAt <= CACHE_TTL_MS).length;
}

export function clearSnapshotCache(): void {
  try {
    localStorage.removeItem(KEYS.SNAPSHOT_CACHE);
  } catch {
    // Ignore
  }
}

// --- Persistent History Helpers ---

function safeLoadHistory<T extends { date: any }>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(item => ({
      ...item,
      date: item?.date ? new Date(item.date) : new Date(),
    }));
  } catch {
    return [];
  }
}

function safeSaveHistory<T>(key: string, items: T[], maxItems: number): void {
  let trimmed = items.slice(0, maxItems);
  while (trimmed.length > 0) {
    try {
      localStorage.setItem(key, JSON.stringify(trimmed));
      return;
    } catch {
      // Storage quota exceeded: drop oldest item and retry
      trimmed = trimmed.slice(0, trimmed.length - 1);
    }
  }
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

export function loadRepoHistory(): RepoHistoryItem[] {
  return safeLoadHistory<RepoHistoryItem>(KEYS.REPO_HISTORY);
}

export function saveRepoHistory(items: RepoHistoryItem[]): void {
  safeSaveHistory(KEYS.REPO_HISTORY, items, MAX_IMAGE_HISTORY);
}

export function loadCompareHistory(): ComparisonHistoryItem[] {
  return safeLoadHistory<ComparisonHistoryItem>(KEYS.COMPARE_HISTORY);
}

export function saveCompareHistory(items: ComparisonHistoryItem[]): void {
  safeSaveHistory(KEYS.COMPARE_HISTORY, items, MAX_COMPARE_HISTORY);
}

export function loadArticleHistory(): ArticleHistoryItem[] {
  return safeLoadHistory<ArticleHistoryItem>(KEYS.ARTICLE_HISTORY);
}

export function saveArticleHistory(items: ArticleHistoryItem[]): void {
  safeSaveHistory(KEYS.ARTICLE_HISTORY, items, MAX_IMAGE_HISTORY);
}

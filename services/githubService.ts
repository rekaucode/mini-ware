/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import {
  RepoFileTree,
  RepoMetadata,
  DependencyEntry,
  ModuleFolder,
  LanguageStat,
  RepoSnapshot,
  ComparisonDiffData,
  MergedDependencyItem,
  MergedModulePlan,
  MergedManifestArtifact,
  MergedBlueprintData,
} from '../types';
import {
  getGitHubToken,
  getCachedSnapshot,
  setCachedSnapshot,
  updateRateLimit,
  GitHubRateLimitInfo,
} from './storageService';

function getGitHubHeaders(accept = 'application/vnd.github+json'): Record<string, string> {
  const { token } = getGitHubToken();
  const headers: Record<string, string> = { Accept: accept };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

function recordRateLimit(response: Response): void {
  const limit = Number(response.headers.get('x-ratelimit-limit'));
  const remaining = Number(response.headers.get('x-ratelimit-remaining'));
  const resetSec = Number(response.headers.get('x-ratelimit-reset'));
  if (!Number.isNaN(limit) && limit > 0 && !Number.isNaN(remaining)) {
    updateRateLimit({
      limit,
      remaining,
      resetAt: !Number.isNaN(resetSec) && resetSec > 0 ? resetSec * 1000 : Date.now() + 3600_000,
      updatedAt: Date.now(),
    });
  }
}

export async function fetchGitHubRateLimit(): Promise<GitHubRateLimitInfo> {
  const response = await fetch('https://api.github.com/rate_limit', {
    headers: getGitHubHeaders(),
  });
  recordRateLimit(response);
  if (response.status === 401) {
    throw new Error('Token GitHub tidak valid atau sudah kedaluwarsa.');
  }
  if (!response.ok) {
    throw new Error(`Gagal memeriksa kuota GitHub API (HTTP ${response.status}).`);
  }
  const data = await response.json();
  const core = data?.resources?.core || data?.rate;
  const info: GitHubRateLimitInfo = {
    limit: Number(core?.limit) || 60,
    remaining: Number(core?.remaining) || 0,
    resetAt: (Number(core?.reset) || Math.floor(Date.now() / 1000) + 3600) * 1000,
    updatedAt: Date.now(),
  };
  updateRateLimit(info);
  return info;
}

const RELEVANT_FILE_REGEX = /\.(js|jsx|ts|tsx|py|go|rs|java|c|cpp|h|hpp|cs|php|rb|swift|kt|dart|json|yaml|yml|toml|xml|html|css|scss|vue|svelte)$/i;

const EXT_LABELS: Record<string, string> = {
  ts: 'TypeScript',
  tsx: 'TypeScript (TSX)',
  js: 'JavaScript',
  jsx: 'JavaScript (JSX)',
  py: 'Python',
  go: 'Go',
  rs: 'Rust',
  java: 'Java',
  kt: 'Kotlin',
  swift: 'Swift',
  dart: 'Dart',
  c: 'C',
  cpp: 'C++',
  h: 'C/C++ Header',
  hpp: 'C++ Header',
  cs: 'C#',
  php: 'PHP',
  rb: 'Ruby',
  vue: 'Vue',
  svelte: 'Svelte',
  css: 'CSS',
  scss: 'SCSS',
  html: 'HTML',
  json: 'JSON',
  yaml: 'YAML',
  yml: 'YAML',
  toml: 'TOML',
  xml: 'XML',
};

const KNOWN_CONFIG_NAMES = new Set([
  'package.json',
  'tsconfig.json',
  'vite.config.ts',
  'vite.config.js',
  'webpack.config.js',
  'webpack.config.ts',
  'rollup.config.js',
  'rollup.config.ts',
  'next.config.js',
  'next.config.mjs',
  'next.config.ts',
  'nuxt.config.ts',
  'tailwind.config.js',
  'tailwind.config.ts',
  'postcss.config.js',
  'eslint.config.js',
  'eslint.config.mjs',
  'babel.config.js',
  'jest.config.js',
  'jest.config.ts',
  'vitest.config.ts',
  'vitest.config.js',
  'pyproject.toml',
  'requirements.txt',
  'setup.py',
  'go.mod',
  'cargo.toml',
  'composer.json',
  'pom.xml',
  'build.gradle',
  'build.gradle.kts',
  'gemfile',
  'pubspec.yaml',
  'dockerfile',
  'docker-compose.yml',
  'docker-compose.yaml',
  'makefile',
  'turbo.json',
  'pnpm-workspace.yaml',
  'lerna.json',
]);

export function parseRepoInput(input: string): { owner: string; repo: string } | null {
  const cleanInput = input.trim().replace(/\/+$/, '').replace(/\.git$/i, '');
  if (!cleanInput) return null;

  const isValidSegment = (s: string) => /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/.test(s);

  try {
    const withProtocol = /^https?:\/\//i.test(cleanInput) ? cleanInput : null;
    if (withProtocol) {
      const url = new URL(withProtocol);
      const host = url.hostname.toLowerCase();
      if (host === 'github.com' || host === 'www.github.com') {
        const parts = url.pathname.split('/').filter(Boolean);
        if (parts.length >= 2) {
          const owner = parts[0];
          const repo = parts[1].replace(/\.git$/i, '');
          if (isValidSegment(owner) && isValidSegment(repo)) {
            return { owner, repo };
          }
        }
      }
      return null;
    }
  } catch {
    return null;
  }

  const parts = cleanInput.split('/').filter(Boolean);
  if (parts.length === 2 && isValidSegment(parts[0]) && isValidSegment(parts[1])) {
    return { owner: parts[0], repo: parts[1] };
  }
  return null;
}

export function sanitizeRepoSlug(input: string): string {
  return input
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}

export function normalizeTargetRepoUrl(input: string): {
  owner: string;
  repo: string;
  cloneUrl: string;
  htmlUrl: string;
} | null {
  const parsed = parseRepoInput(input);
  if (!parsed) return null;
  return {
    owner: parsed.owner,
    repo: parsed.repo,
    cloneUrl: `https://github.com/${parsed.owner}/${parsed.repo}.git`,
    htmlUrl: `https://github.com/${parsed.owner}/${parsed.repo}`,
  };
}

export interface CreatedRepoResult {
  owner: string;
  repo: string;
  fullName: string;
  htmlUrl: string;
  cloneUrl: string;
  defaultBranch: string;
  isPrivate: boolean;
}

export interface StarterFileInput {
  path: string;
  content: string;
  message: string;
}

function utf8ToBase64(content: string): string {
  const bytes = new TextEncoder().encode(content);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export async function createGitHubRepository(params: {
  name: string;
  description?: string;
  isPrivate: boolean;
}): Promise<CreatedRepoResult> {
  const { token } = getGitHubToken();
  if (!token) {
    throw new Error('Token GitHub belum diatur. Tambahkan token di Pengaturan GitHub terlebih dahulu.');
  }

  const slug = sanitizeRepoSlug(params.name);
  if (!slug || !/^[a-zA-Z0-9._-]{1,100}$/.test(slug)) {
    throw new Error('Nama repositori tidak valid. Gunakan huruf, angka, tanda hubung (-), garis bawah (_), atau titik (.).');
  }

  const response = await fetch('https://api.github.com/user/repos', {
    method: 'POST',
    headers: {
      ...getGitHubHeaders(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: slug,
      description: (params.description || '').trim().slice(0, 350),
      private: params.isPrivate,
      auto_init: false,
    }),
  });
  recordRateLimit(response);

  if (response.status === 401) {
    throw new Error('Token GitHub tidak valid atau sudah kedaluwarsa.');
  }
  if (response.status === 403) {
    throw new Error(
      'Izin token tidak cukup untuk membuat repositori. Gunakan Fine-grained PAT dengan izin "Administration: Read & write" & "Contents: Read & write", atau Classic token dengan scope "repo".'
    );
  }
  if (response.status === 422) {
    const errBody = await response.json().catch(() => null);
    const detail = errBody?.errors?.[0]?.message || errBody?.message || 'Nama repositori sudah digunakan.';
    throw new Error(`Tidak dapat membuat repositori "${slug}": ${detail}`);
  }
  if (!response.ok) {
    throw new Error(`Gagal membuat repositori di GitHub (HTTP ${response.status}).`);
  }

  const data = await response.json();
  const owner = data?.owner?.login || '';
  const repo = data?.name || slug;
  const fullName = data?.full_name || `${owner}/${repo}`;
  return {
    owner,
    repo,
    fullName,
    htmlUrl: data?.html_url || `https://github.com/${fullName}`,
    cloneUrl: data?.clone_url || `https://github.com/${fullName}.git`,
    defaultBranch: data?.default_branch || 'main',
    isPrivate: Boolean(data?.private),
  };
}

export async function uploadStarterFilesToRepo(
  owner: string,
  repo: string,
  branch: string,
  files: StarterFileInput[],
  onProgress?: (current: number, total: number, path: string) => void
): Promise<{ uploaded: string[]; branch: string }> {
  const { token } = getGitHubToken();
  if (!token) {
    throw new Error('Token GitHub belum diatur.');
  }

  const safeBranch = branch || 'main';
  const uploaded: string[] = [];

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const cleanPath = file.path.replace(/^\/+/, '');
    const encodedPath = cleanPath.split('/').map(encodeURIComponent).join('/');
    onProgress?.(i + 1, files.length, cleanPath);

    // Check existing sha so re-running upload updates files cleanly
    let existingSha: string | undefined;
    try {
      const checkRes = await fetch(
        `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(safeBranch)}`,
        { headers: getGitHubHeaders() }
      );
      recordRateLimit(checkRes);
      if (checkRes.ok) {
        const meta = await checkRes.json();
        if (typeof meta?.sha === 'string') existingSha = meta.sha;
      }
    } catch {
      // Empty repo or new file — proceed without sha
    }

    const body: Record<string, string> = {
      message: file.message,
      content: utf8ToBase64(file.content),
      branch: safeBranch,
    };
    if (existingSha) body.sha = existingSha;

    const putRes = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}`,
      {
        method: 'PUT',
        headers: {
          ...getGitHubHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      }
    );
    recordRateLimit(putRes);

    if (putRes.status === 401) {
      throw new Error('Token GitHub tidak valid atau sudah kedaluwarsa.');
    }
    if (putRes.status === 403 || putRes.status === 404) {
      const errBody = await putRes.json().catch(() => null);
      const isWorkflow = cleanPath.startsWith('.github/workflows/');
      if (isWorkflow) {
        throw new Error(
          'Token GitHub belum memiliki izin "workflow". Centang izin "Workflows: Read & write" (Fine-grained) atau scope "workflow" (Classic) lalu coba lagi.'
        );
      }
      const detail = errBody?.message || `HTTP ${putRes.status}`;
      throw new Error(
        `Izin token tidak cukup untuk mengunggah "${cleanPath}" (${detail}). Aktifkan "Contents: Read & write" atau scope "repo".`
      );
    }
    if (!putRes.ok) {
      const errBody = await putRes.json().catch(() => null);
      const detail = errBody?.message || `HTTP ${putRes.status}`;
      if (cleanPath.startsWith('.github/workflows/') && detail.toLowerCase().includes('workflow')) {
        throw new Error(
          'Token GitHub belum memiliki izin "workflow". Centang izin "Workflows: Read & write" (Fine-grained) atau scope "workflow" (Classic) lalu coba lagi.'
        );
      }
      throw new Error(`Gagal mengunggah "${cleanPath}": ${detail}`);
    }

    uploaded.push(cleanPath);
  }

  return { uploaded, branch: safeBranch };
}

export interface WorkflowRunInfo {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
  htmlUrl: string;
  createdAt: string;
}

export async function fetchLatestWorkflowRun(
  owner: string,
  repo: string
): Promise<WorkflowRunInfo | null> {
  try {
    const res = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/runs?per_page=1`,
      { headers: getGitHubHeaders() }
    );
    recordRateLimit(res);
    if (!res.ok) return null;
    const data = await res.json();
    const run = data?.workflow_runs?.[0];
    if (!run) return null;
    return {
      id: Number(run.id),
      name: run.name || 'Merge & Build APK',
      status: run.status || 'queued',
      conclusion: run.conclusion || null,
      htmlUrl: run.html_url || `https://github.com/${owner}/${repo}/actions`,
      createdAt: run.created_at || '',
    };
  } catch {
    return null;
  }
}

export async function fetchRepoFileTree(owner: string, repo: string): Promise<RepoFileTree[]> {
  const headers = getGitHubHeaders();
  let branches = ['main', 'master'];

  // Resolve real default branch when possible (also works for private repos with token)
  try {
    const metaRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, { headers });
    recordRateLimit(metaRes);
    if (metaRes.status === 401) {
      throw new Error('Token GitHub tidak valid atau tidak memiliki izin untuk repositori ini.');
    }
    if (metaRes.status === 403 || metaRes.status === 429) {
      throw new Error(formatRateLimitError(metaRes));
    }
    if (metaRes.ok) {
      const meta = await metaRes.json();
      if (meta?.default_branch) {
        branches = Array.from(new Set([meta.default_branch, 'main', 'master']));
      }
    }
  } catch (err: any) {
    if (err?.message?.includes('rate limit') || err?.message?.includes('Token GitHub')) {
      throw err;
    }
  }

  for (const branch of branches) {
    try {
      const response = await fetch(
        `https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
        { headers }
      );
      recordRateLimit(response);

      if (response.ok) {
        const data = await response.json();

        if (data.truncated) {
          console.warn('Warning: Repository tree is too large and was truncated by GitHub API.');
        }

        return (data.tree || []).filter((item: any) =>
          item.type === 'blob' &&
          item.path.match(/\.(js|jsx|ts|tsx|py|go|rs|java|c|cpp|h|hpp|cs|php|rb|swift|kt|dart|json|yaml|yml|toml|xml|html|css)$/i) &&
          !item.path.includes('node_modules') &&
          !item.path.includes('dist/') &&
          !item.path.includes('build/') &&
          !item.path.startsWith('.')
        );
      }

      if (response.status === 401) {
        throw new Error('Token GitHub tidak valid atau sudah kedaluwarsa.');
      }
      if (response.status === 403 || response.status === 429) {
        throw new Error(formatRateLimitError(response));
      }
    } catch (error: any) {
      if (
        error?.message?.includes('rate limit') ||
        error?.message?.includes('kuota') ||
        error?.message?.includes('Token GitHub')
      ) {
        throw error;
      }
      if (branch === branches[branches.length - 1]) {
        console.error('Error fetching repo tree:', error);
      }
    }
  }

  throw new Error(
    `Gagal mengambil repositori "${owner}/${repo}". Mungkin privat (tambahkan Token GitHub di Pengaturan), tidak ditemukan, atau memakai branch default non-standar.`
  );
}

function formatRateLimitError(response: Response): string {
  const remaining = response.headers.get('x-ratelimit-remaining');
  const reset = response.headers.get('x-ratelimit-reset');
  if (remaining === '0' && reset) {
    const minutes = Math.max(1, Math.ceil((Number(reset) * 1000 - Date.now()) / 60000));
    return `Batas rate limit GitHub API tercapai. Reset dalam ~${minutes} menit. Tambahkan Token GitHub di Pengaturan untuk limit 5.000/jam.`;
  }
  return 'Batas rate limit GitHub API tercapai. Tambahkan Token GitHub di Pengaturan atau coba lagi nanti.';
}

async function fetchRawFile(owner: string, repo: string, branch: string, filePath: string): Promise<string | null> {
  const { token } = getGitHubToken();
  const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
  try {
    // Use authenticated Contents API when a token is set so private repos work seamlessly
    if (token) {
      const apiRes = await fetch(
        `https://api.github.com/repos/${owner}/${repo}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`,
        { headers: getGitHubHeaders('application/vnd.github.raw+json') }
      );
      recordRateLimit(apiRes);
      if (apiRes.ok) {
        const text = await apiRes.text();
        return text.slice(0, 200_000);
      }
    }
    const response = await fetch(
      `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(branch)}/${encodedPath}`
    );
    if (!response.ok) return null;
    const text = await response.text();
    return text.slice(0, 200_000);
  } catch {
    return null;
  }
}

function parsePackageJson(content: string, sourceFile: string): DependencyEntry[] {
  try {
    const pkg = JSON.parse(content);
    const entries: DependencyEntry[] = [];
    const groups: { key: string; source: DependencyEntry['source'] }[] = [
      { key: 'dependencies', source: 'dependencies' },
      { key: 'devDependencies', source: 'devDependencies' },
      { key: 'peerDependencies', source: 'peerDependencies' },
    ];
    for (const { key, source } of groups) {
      const block = pkg?.[key];
      if (block && typeof block === 'object') {
        for (const [name, ver] of Object.entries(block)) {
          if (typeof ver === 'string') {
            entries.push({ name, version: ver, source, manifest: sourceFile });
          }
        }
      }
    }
    return entries;
  } catch {
    return [];
  }
}

function parseRequirementsTxt(content: string, sourceFile: string): DependencyEntry[] {
  const entries: DependencyEntry[] = [];
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.split('#')[0].trim();
    if (!line || line.startsWith('-')) continue;
    const match = line.match(/^([a-zA-Z0-9._-]+(?:\[[^\]]+\])?)\s*([=<>!~]=?.*)?$/);
    if (match) {
      entries.push({
        name: match[1].trim(),
        version: (match[2] || '*').trim(),
        source: 'requirements',
        manifest: sourceFile,
      });
    }
  }
  return entries;
}

function parsePyprojectToml(content: string, sourceFile: string): DependencyEntry[] {
  const entries: DependencyEntry[] = [];
  let section = '';
  let inDepsArray = false;

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const secMatch = line.match(/^\[([^\]]+)\]$/);
    if (secMatch) {
      section = secMatch[1].trim();
      inDepsArray = false;
      continue;
    }

    if (section === 'project' && /^dependencies\s*=\s*\[/.test(line)) {
      inDepsArray = true;
      const inlineItems = line.match(/"([^"]+)"|'([^']+)'/g) || [];
      for (const item of inlineItems) {
        const clean = item.slice(1, -1).split(';')[0].trim();
        const m = clean.match(/^([a-zA-Z0-9._-]+(?:\[[^\]]+\])?)\s*([=<>!~]=?.*)?$/);
        if (m) entries.push({ name: m[1], version: (m[2] || '*').trim(), source: 'requirements', manifest: sourceFile });
      }
      if (line.includes(']')) inDepsArray = false;
      continue;
    }

    if (inDepsArray) {
      const mItem = line.match(/^["']([^"']+)["']/);
      if (mItem) {
        const clean = mItem[1].split(';')[0].trim();
        const m = clean.match(/^([a-zA-Z0-9._-]+(?:\[[^\]]+\])?)\s*([=<>!~]=?.*)?$/);
        if (m) entries.push({ name: m[1], version: (m[2] || '*').trim(), source: 'requirements', manifest: sourceFile });
      }
      if (line.includes(']')) inDepsArray = false;
      continue;
    }

    if (section === 'tool.poetry.dependencies' || section === 'tool.poetry.group.dev.dependencies' || section === 'tool.poetry.dev-dependencies') {
      const kv = line.match(/^([a-zA-Z0-9._-]+)\s*=\s*(.+)$/);
      if (kv && kv[1].toLowerCase() !== 'python') {
        const isDev = section.includes('dev');
        const val = kv[2].replace(/["']/g, '').trim();
        const verMatch = val.match(/version\s*=\s*([^,}]+)/);
        entries.push({
          name: kv[1],
          version: verMatch ? verMatch[1].trim() : val.slice(0, 24),
          source: isDev ? 'devDependencies' : 'requirements',
          manifest: sourceFile,
        });
      }
    }
  }
  return entries;
}

function parseGoMod(content: string, sourceFile: string): DependencyEntry[] {
  const entries: DependencyEntry[] = [];
  let inRequireBlock = false;
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.split('//')[0].trim();
    if (!line) continue;
    if (/^require\s*\($/.test(line)) {
      inRequireBlock = true;
      continue;
    }
    if (inRequireBlock && line === ')') {
      inRequireBlock = false;
      continue;
    }
    if (inRequireBlock) {
      const parts = line.split(/\s+/);
      if (parts.length >= 2) {
        entries.push({ name: parts[0], version: parts[1], source: 'go', manifest: sourceFile });
      }
    } else if (line.startsWith('require ')) {
      const parts = line.replace(/^require\s+/, '').split(/\s+/);
      if (parts.length >= 2) {
        entries.push({ name: parts[0], version: parts[1], source: 'go', manifest: sourceFile });
      }
    }
  }
  return entries;
}

function parseCargoToml(content: string, sourceFile: string): DependencyEntry[] {
  const entries: DependencyEntry[] = [];
  let section = '';
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.split('#')[0].trim();
    if (!line) continue;
    const secMatch = line.match(/^\[([^\]]+)\]$/);
    if (secMatch) {
      section = secMatch[1].trim();
      continue;
    }
    if (section === 'dependencies' || section === 'dev-dependencies' || section === 'build-dependencies') {
      const kv = line.match(/^([a-zA-Z0-9._-]+)\s*=\s*(.+)$/);
      if (kv) {
        const rawVal = kv[2].trim();
        const verMatch = rawVal.match(/version\s*=\s*["']([^"']+)["']/);
        const simpleVer = rawVal.match(/^["']([^"']+)["']$/);
        entries.push({
          name: kv[1],
          version: verMatch ? verMatch[1] : simpleVer ? simpleVer[1] : '*',
          source: section === 'dependencies' ? 'cargo' : 'devDependencies',
          manifest: sourceFile,
        });
      }
    }
  }
  return entries;
}

function parseComposerJson(content: string, sourceFile: string): DependencyEntry[] {
  try {
    const pkg = JSON.parse(content);
    const entries: DependencyEntry[] = [];
    for (const [key, source] of [['require', 'composer'], ['require-dev', 'devDependencies']] as const) {
      const block = pkg?.[key];
      if (block && typeof block === 'object') {
        for (const [name, ver] of Object.entries(block)) {
          if (typeof ver === 'string' && name !== 'php') {
            entries.push({ name, version: ver, source, manifest: sourceFile });
          }
        }
      }
    }
    return entries;
  } catch {
    return [];
  }
}

function parsePubspecYaml(content: string, sourceFile: string): DependencyEntry[] {
  const entries: DependencyEntry[] = [];
  let section = '';
  for (const rawLine of content.split(/\r?\n/)) {
    if (!rawLine.trim() || rawLine.trim().startsWith('#')) continue;
    if (/^(dependencies|dev_dependencies):\s*$/.test(rawLine)) {
      section = rawLine.replace(':', '').trim();
      continue;
    }
    if (!/^\s/.test(rawLine)) {
      section = '';
      continue;
    }
    if ((section === 'dependencies' || section === 'dev_dependencies') && /^\s{2}[a-zA-Z0-9_]+:/.test(rawLine)) {
      const m = rawLine.trim().match(/^([a-zA-Z0-9_]+):\s*(.*)$/);
      if (m && m[1] !== 'flutter' && m[1] !== 'flutter_test') {
        const ver = m[2].replace(/["']/g, '').trim() || '*';
        entries.push({
          name: m[1],
          version: ver,
          source: section === 'dependencies' ? 'other' : 'devDependencies',
          manifest: sourceFile,
        });
      }
    }
  }
  return entries;
}

function parseManifest(filePath: string, content: string): DependencyEntry[] {
  const base = filePath.split('/').pop()?.toLowerCase() || '';
  if (base === 'package.json') return parsePackageJson(content, filePath);
  if (base === 'requirements.txt') return parseRequirementsTxt(content, filePath);
  if (base === 'pyproject.toml') return parsePyprojectToml(content, filePath);
  if (base === 'go.mod') return parseGoMod(content, filePath);
  if (base === 'cargo.toml') return parseCargoToml(content, filePath);
  if (base === 'composer.json') return parseComposerJson(content, filePath);
  if (base === 'pubspec.yaml') return parsePubspecYaml(content, filePath);
  return [];
}

function computeLanguageBreakdown(fileTree: RepoFileTree[]): LanguageStat[] {
  const counts = new Map<string, number>();
  for (const file of fileTree) {
    const match = file.path.match(/\.([a-zA-Z0-9]+)$/);
    if (!match) continue;
    const ext = match[1].toLowerCase();
    counts.set(ext, (counts.get(ext) || 0) + 1);
  }
  const total = Array.from(counts.values()).reduce((sum, n) => sum + n, 0) || 1;
  return Array.from(counts.entries())
    .map(([ext, count]) => ({
      ext,
      label: EXT_LABELS[ext] || ext.toUpperCase(),
      count,
      percentage: Math.round((count / total) * 1000) / 10,
    }))
    .sort((a, b) => b.count - a.count);
}

function computeModules(fileTree: RepoFileTree[]): ModuleFolder[] {
  const folderMap = new Map<string, { fileCount: number; extCounts: Map<string, number>; sampleFiles: string[] }>();

  for (const file of fileTree) {
    const parts = file.path.split('/');
    const topName = parts.length > 1 ? parts[0] : '(root)';
    let entry = folderMap.get(topName);
    if (!entry) {
      entry = { fileCount: 0, extCounts: new Map(), sampleFiles: [] };
      folderMap.set(topName, entry);
    }
    entry.fileCount += 1;
    if (entry.sampleFiles.length < 6) {
      entry.sampleFiles.push(file.path);
    }
    const extMatch = file.path.match(/\.([a-zA-Z0-9]+)$/);
    if (extMatch) {
      const ext = extMatch[1].toLowerCase();
      entry.extCounts.set(ext, (entry.extCounts.get(ext) || 0) + 1);
    }
  }

  return Array.from(folderMap.entries())
    .map(([name, info]) => ({
      name,
      path: name === '(root)' ? '/' : `${name}/`,
      fileCount: info.fileCount,
      extensions: Array.from(info.extCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([ext]) => ext),
      sampleFiles: info.sampleFiles,
    }))
    .sort((a, b) => b.fileCount - a.fileCount);
}

export interface FetchSnapshotOptions {
  forceRefresh?: boolean;
}

export async function fetchRepoSnapshot(
  owner: string,
  repo: string,
  options: FetchSnapshotOptions = {}
): Promise<RepoSnapshot> {
  if (!options.forceRefresh) {
    const cached = getCachedSnapshot(owner, repo);
    if (cached) {
      return cached;
    }
  }

  const headers = getGitHubHeaders();

  // 1. Fetch repository metadata to resolve the true default branch & stats
  const metaResponse = await fetch(`https://api.github.com/repos/${owner}/${repo}`, { headers });
  recordRateLimit(metaResponse);
  if (metaResponse.status === 401) {
    throw new Error('Token GitHub tidak valid atau tidak memiliki izin untuk membaca repositori ini.');
  }
  if (metaResponse.status === 403 || metaResponse.status === 429) {
    throw new Error(formatRateLimitError(metaResponse));
  }
  if (metaResponse.status === 404) {
    throw new Error(`Repositori "${owner}/${repo}" tidak ditemukan atau bersifat privat (atur Token GitHub di Pengaturan).`);
  }
  if (!metaResponse.ok) {
    throw new Error(`Gagal memuat metadata untuk "${owner}/${repo}" (HTTP ${metaResponse.status}).`);
  }

  const metaJson = await metaResponse.json();
  const defaultBranch: string = metaJson.default_branch || 'main';
  const metadata: RepoMetadata = {
    owner: metaJson.owner?.login || owner,
    repo: metaJson.name || repo,
    fullName: metaJson.full_name || `${owner}/${repo}`,
    description: metaJson.description || '',
    language: metaJson.language || null,
    defaultBranch,
    stars: Number(metaJson.stargazers_count) || 0,
    forks: Number(metaJson.forks_count) || 0,
    openIssues: Number(metaJson.open_issues_count) || 0,
    license: metaJson.license?.spdx_id || metaJson.license?.name || null,
    topics: Array.isArray(metaJson.topics) ? metaJson.topics.slice(0, 8) : [],
    updatedAt: metaJson.updated_at || '',
    htmlUrl: metaJson.html_url || `https://github.com/${owner}/${repo}`,
    isPrivate: Boolean(metaJson.private),
  };

  // 2. Fetch full recursive git tree
  const branchCandidates = Array.from(new Set([defaultBranch, 'main', 'master']));
  let rawTree: any[] = [];
  let resolvedBranch = defaultBranch;
  let truncated = false;
  let treeOk = false;

  for (const branch of branchCandidates) {
    const treeRes = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
      { headers }
    );
    recordRateLimit(treeRes);
    if (treeRes.ok) {
      const treeJson = await treeRes.json();
      rawTree = Array.isArray(treeJson.tree) ? treeJson.tree : [];
      truncated = Boolean(treeJson.truncated);
      resolvedBranch = branch;
      treeOk = true;
      break;
    }
    if (treeRes.status === 401) {
      throw new Error('Token GitHub tidak valid atau sudah kedaluwarsa.');
    }
    if (treeRes.status === 403 || treeRes.status === 429) {
      throw new Error(formatRateLimitError(treeRes));
    }
  }

  if (!treeOk) {
    throw new Error(`Tidak dapat mengambil struktur file untuk "${owner}/${repo}".`);
  }

  metadata.defaultBranch = resolvedBranch;

  const allBlobs: { path: string; type: string }[] = rawTree.filter((item: any) => item.type === 'blob' && typeof item.path === 'string');

  // Inspect infra markers on the raw tree before filtering dotfiles
  const hasCi = allBlobs.some(item =>
    item.path.startsWith('.github/workflows/') ||
    item.path === '.gitlab-ci.yml' ||
    item.path === '.circleci/config.yml' ||
    item.path === 'Jenkinsfile'
  );
  const hasDocker = allBlobs.some(item => /(^|\/)(dockerfile|docker-compose\.ya?ml)$/i.test(item.path));
  const hasTests = allBlobs.some(item =>
    /(^|\/)(tests?|__tests__|spec|e2e)(\/|$)/i.test(item.path) ||
    /\.(test|spec)\.(js|jsx|ts|tsx|py|go|rs|java|kt|rb|php)$/i.test(item.path) ||
    /_test\.go$/i.test(item.path)
  );

  // Filter noise files for structural analysis
  const fileTree: RepoFileTree[] = allBlobs
    .filter(item =>
      RELEVANT_FILE_REGEX.test(item.path) &&
      !item.path.includes('node_modules/') &&
      !item.path.startsWith('node_modules/') &&
      !item.path.includes('/dist/') &&
      !item.path.startsWith('dist/') &&
      !item.path.includes('/build/') &&
      !item.path.startsWith('build/') &&
      !item.path.includes('/vendor/') &&
      !item.path.startsWith('vendor/') &&
      !item.path.startsWith('.')
    )
    .map(item => ({ path: item.path, type: item.type }));

  // Detect config files (root & depth 1)
  const configFiles = allBlobs
    .filter(item => {
      const parts = item.path.split('/');
      const base = parts[parts.length - 1].toLowerCase();
      return parts.length <= 2 && KNOWN_CONFIG_NAMES.has(base);
    })
    .map(item => item.path)
    .slice(0, 30);

  // Detect dependency manifests (root first, then up to 2 shallow workspace manifests)
  const manifestCandidates = [
    'package.json',
    'requirements.txt',
    'pyproject.toml',
    'go.mod',
    'Cargo.toml',
    'composer.json',
    'pubspec.yaml',
  ];

  const blobPathsSet = new Set(allBlobs.map(b => b.path));
  const rootManifests = manifestCandidates.filter(m => blobPathsSet.has(m));
  let selectedManifests = rootManifests.slice(0, 4);

  if (selectedManifests.length === 0) {
    const shallowManifests = allBlobs
      .filter(b => {
        const parts = b.path.split('/');
        return parts.length === 2 && manifestCandidates.includes(parts[1]);
      })
      .map(b => b.path)
      .slice(0, 3);
    selectedManifests = shallowManifests;
  }

  const fetchedManifests = await Promise.all(
    selectedManifests.map(async mPath => ({
      path: mPath,
      content: await fetchRawFile(owner, repo, resolvedBranch, mPath),
    }))
  );

  const depMap = new Map<string, DependencyEntry>();
  const manifestSources: string[] = [];

  for (const { path: mPath, content } of fetchedManifests) {
    if (!content) continue;
    const parsed = parseManifest(mPath, content);
    if (parsed.length > 0) {
      manifestSources.push(mPath);
      for (const dep of parsed) {
        const key = `${dep.name.toLowerCase()}::${dep.source}`;
        if (!depMap.has(key)) {
          depMap.set(key, dep);
        }
      }
    }
  }

  const dependencies = Array.from(depMap.values()).sort((a, b) => a.name.localeCompare(b.name));
  const languageBreakdown = computeLanguageBreakdown(fileTree);
  const modules = computeModules(fileTree);

  const snapshot: RepoSnapshot = {
    metadata,
    fileTree,
    totalFilteredFiles: fileTree.length,
    truncated,
    languageBreakdown,
    dependencies,
    manifestSources,
    modules,
    configFiles,
    hasTests,
    hasDocker,
    hasCi,
  };
  setCachedSnapshot(owner, repo, snapshot);
  return snapshot;
}

export function computeComparisonDiff(a: RepoSnapshot, b: RepoSnapshot): ComparisonDiffData {
  // 1. Dependency comparison (group by normalized package name, keeping primary entry)
  const mapDeps = (deps: DependencyEntry[]) => {
    const map = new Map<string, DependencyEntry>();
    for (const d of deps) {
      const k = d.name.toLowerCase();
      const existing = map.get(k);
      if (!existing || (existing.source === 'devDependencies' && d.source !== 'devDependencies')) {
        map.set(k, d);
      }
    }
    return map;
  };

  const depsA = mapDeps(a.dependencies);
  const depsB = mapDeps(b.dependencies);

  const sharedDeps: ComparisonDiffData['sharedDeps'] = [];
  const onlyADeps: DependencyEntry[] = [];
  const onlyBDeps: DependencyEntry[] = [];

  for (const [key, entryA] of depsA.entries()) {
    const entryB = depsB.get(key);
    if (entryB) {
      const normA = entryA.version.replace(/[\^~]/g, '').trim();
      const normB = entryB.version.replace(/[\^~]/g, '').trim();
      sharedDeps.push({
        name: entryA.name,
        versionA: entryA.version,
        versionB: entryB.version,
        sourceA: entryA.source,
        sourceB: entryB.source,
        sameVersion: normA === normB,
      });
    } else {
      onlyADeps.push(entryA);
    }
  }

  for (const [key, entryB] of depsB.entries()) {
    if (!depsA.has(key)) {
      onlyBDeps.push(entryB);
    }
  }

  sharedDeps.sort((x, y) => Number(x.sameVersion) - Number(y.sameVersion) || x.name.localeCompare(y.name));
  onlyADeps.sort((x, y) => x.name.localeCompare(y.name));
  onlyBDeps.sort((x, y) => x.name.localeCompare(y.name));

  // 2. Module / top-level directory comparison
  const modsA = new Map(a.modules.map(m => [m.name.toLowerCase(), m]));
  const modsB = new Map(b.modules.map(m => [m.name.toLowerCase(), m]));

  const sharedModules: ComparisonDiffData['sharedModules'] = [];
  const onlyAModules: ModuleFolder[] = [];
  const onlyBModules: ModuleFolder[] = [];

  for (const [key, mA] of modsA.entries()) {
    const mB = modsB.get(key);
    if (mB) {
      sharedModules.push({
        name: mA.name,
        countA: mA.fileCount,
        countB: mB.fileCount,
        extensionsA: mA.extensions,
        extensionsB: mB.extensions,
      });
    } else {
      onlyAModules.push(mA);
    }
  }
  for (const [key, mB] of modsB.entries()) {
    if (!modsA.has(key)) {
      onlyBModules.push(mB);
    }
  }

  sharedModules.sort((x, y) => (y.countA + y.countB) - (x.countA + x.countB));

  // 3. Language / stack extension breakdown comparison
  const langsA = new Map(a.languageBreakdown.map(l => [l.label, l]));
  const langsB = new Map(b.languageBreakdown.map(l => [l.label, l]));
  const allLabels = Array.from(new Set([...langsA.keys(), ...langsB.keys()]));

  const languageComparison = allLabels
    .map(label => {
      const la = langsA.get(label);
      const lb = langsB.get(label);
      return {
        label,
        countA: la?.count || 0,
        countB: lb?.count || 0,
        pctA: la?.percentage || 0,
        pctB: lb?.percentage || 0,
        status: la && lb ? 'shared' as const : la ? 'onlyA' as const : 'onlyB' as const,
      };
    })
    .sort((x, y) => (y.pctA + y.pctB) - (x.pctA + x.pctB));

  // 4. Config file comparison (normalize by basename)
  const cfgA = new Set(a.configFiles.map(p => p.split('/').pop() || p));
  const cfgB = new Set(b.configFiles.map(p => p.split('/').pop() || p));
  const sharedConfigs = Array.from(cfgA).filter(c => cfgB.has(c)).sort();
  const onlyAConfigs = Array.from(cfgA).filter(c => !cfgB.has(c)).sort();
  const onlyBConfigs = Array.from(cfgB).filter(c => !cfgA.has(c)).sort();

  return {
    sharedDeps,
    onlyADeps,
    onlyBDeps,
    versionDiffCount: sharedDeps.filter(d => !d.sameVersion).length,
    sharedModules,
    onlyAModules,
    onlyBModules,
    languageComparison,
    sharedConfigs,
    onlyAConfigs,
    onlyBConfigs,
  };
}

function parseSemverParts(version: string): number[] | null {
  const cleaned = version.replace(/^[^0-9]*/, '').split(/[-+\s]/)[0];
  if (!cleaned || !/^\d+(\.\d+){0,2}$/.test(cleaned)) return null;
  const parts = cleaned.split('.').map(n => parseInt(n, 10));
  while (parts.length < 3) parts.push(0);
  return parts;
}

function pickHigherVersion(verA: string, verB: string): {
  chosen: string;
  alt?: string;
  conflictStatus: 'none' | 'aligned' | 'review';
  note: string;
} {
  const normA = verA.replace(/[\^~]/g, '').trim();
  const normB = verB.replace(/[\^~]/g, '').trim();
  if (normA === normB) {
    return { chosen: verA, conflictStatus: 'none', note: 'Identical version in both repos' };
  }
  const pA = parseSemverParts(verA);
  const pB = parseSemverParts(verB);
  if (pA && pB) {
    for (let i = 0; i < 3; i++) {
      if (pA[i] !== pB[i]) {
        const aWins = pA[i] > pB[i];
        const majorDiff = i === 0;
        return {
          chosen: aWins ? verA : verB,
          alt: aWins ? verB : verA,
          conflictStatus: majorDiff ? 'review' : 'aligned',
          note: majorDiff
            ? `Major drift (${verA} vs ${verB}) — selected higher, verify compatibility adapter`
            : `Aligned to newer ${aWins ? 'A' : 'B'} version (${aWins ? verA : verB})`,
        };
      }
    }
    return { chosen: verA, alt: verB, conflictStatus: 'aligned', note: `Aligned (${verA} / ${verB})` };
  }
  return {
    chosen: verA,
    alt: verB,
    conflictStatus: 'review',
    note: `Non-standard ranges (${verA} vs ${verB}) — keep dual-check during merge`,
  };
}

function detectEcosystem(manifestSources: string[]): string {
  const lower = manifestSources.map(s => s.toLowerCase());
  if (lower.some(s => s.endsWith('package.json'))) return 'node';
  if (lower.some(s => s.endsWith('requirements.txt') || s.endsWith('pyproject.toml'))) return 'python';
  if (lower.some(s => s.endsWith('go.mod'))) return 'go';
  if (lower.some(s => s.endsWith('cargo.toml'))) return 'rust';
  if (lower.some(s => s.endsWith('composer.json'))) return 'php';
  if (lower.some(s => s.endsWith('pubspec.yaml'))) return 'dart';
  return 'generic';
}

export function computeMergedBlueprint(
  a: RepoSnapshot,
  b: RepoSnapshot,
  diff: ComparisonDiffData
): MergedBlueprintData {
  const ecoA = detectEcosystem(a.manifestSources);
  const ecoB = detectEcosystem(b.manifestSources);
  const isPolyglot = ecoA !== 'generic' && ecoB !== 'generic' && ecoA !== ecoB;

  // 1. Lossless union of dependencies (preserve 100% of A and B)
  const mergedDeps: MergedDependencyItem[] = [];

  // Shared deps with smart resolution
  for (const s of diff.sharedDeps) {
    const res = pickHigherVersion(s.versionA, s.versionB);
    const chosenSource: DependencyEntry['source'] =
      s.sourceA !== 'devDependencies' ? s.sourceA : s.sourceB;
    mergedDeps.push({
      name: s.name,
      version: res.chosen,
      altVersion: res.alt,
      source: chosenSource,
      manifest: isPolyglot ? `${ecoA}+${ecoB}` : (a.manifestSources[0] || b.manifestSources[0] || 'manifest'),
      origin: 'shared',
      conflictStatus: res.conflictStatus,
      resolutionNote: res.note,
    });
  }

  for (const d of diff.onlyADeps) {
    mergedDeps.push({
      name: d.name,
      version: d.version,
      source: d.source,
      manifest: d.manifest,
      origin: 'A',
      conflictStatus: 'none',
      resolutionNote: `Preserved from ${a.metadata.repo}`,
    });
  }

  for (const d of diff.onlyBDeps) {
    mergedDeps.push({
      name: d.name,
      version: d.version,
      source: d.source,
      manifest: d.manifest,
      origin: 'B',
      conflictStatus: 'none',
      resolutionNote: `Preserved from ${b.metadata.repo}`,
    });
  }

  mergedDeps.sort((x, y) => {
    const rank = (c: MergedDependencyItem['conflictStatus']) => (c === 'review' ? 0 : c === 'aligned' ? 1 : 2);
    return rank(x.conflictStatus) - rank(y.conflictStatus) || x.name.localeCompare(y.name);
  });

  // 2. Lossless union of modules / top-level layout
  const mergedModules: MergedModulePlan[] = [];
  const slugA = a.metadata.repo.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 18) || 'repo-a';
  const slugB = b.metadata.repo.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 18) || 'repo-b';

  for (const sm of diff.sharedModules) {
    const extSet = Array.from(new Set([...sm.extensionsA, ...sm.extensionsB])).slice(0, 5);
    const isRoot = sm.name === '(root)';
    mergedModules.push({
      name: sm.name,
      targetPath: isRoot ? '/' : `${sm.name}/`,
      origin: 'merged',
      fileCountA: sm.countA,
      fileCountB: sm.countB,
      extensions: extSet,
      collisionStrategy: isRoot
        ? 'Unify root entry configs; keep unique scripts/files from both repos'
        : isPolyglot
          ? `Namespace cleanly as ${sm.name}/${slugA}/ and ${sm.name}/${slugB}/ with shared bridge`
          : `Merge non-conflicting files in ${sm.name}/; isolate colliding filenames under ${slugA}/ & ${slugB}/`,
    });
  }

  for (const mA of diff.onlyAModules) {
    mergedModules.push({
      name: mA.name,
      targetPath: mA.path,
      origin: 'A',
      fileCountA: mA.fileCount,
      fileCountB: 0,
      extensions: mA.extensions,
      collisionStrategy: `Preserve directly from ${a.metadata.repo} (no conflict)`,
    });
  }

  for (const mB of diff.onlyBModules) {
    mergedModules.push({
      name: mB.name,
      targetPath: mB.path,
      origin: 'B',
      fileCountA: 0,
      fileCountB: mB.fileCount,
      extensions: mB.extensions,
      collisionStrategy: `Preserve directly from ${b.metadata.repo} (no conflict)`,
    });
  }

  mergedModules.sort((x, y) => (y.fileCountA + y.fileCountB) - (x.fileCountA + x.fileCountB));

  // 3. All languages & configs union
  const allLanguages = Array.from(
    new Set([
      ...(a.metadata.language ? [a.metadata.language] : []),
      ...(b.metadata.language ? [b.metadata.language] : []),
      ...diff.languageComparison.slice(0, 12).map(l => l.label),
    ])
  );

  const allConfigs: MergedBlueprintData['allConfigs'] = [
    ...diff.sharedConfigs.map(name => ({ name, origin: 'shared' as const })),
    ...diff.onlyAConfigs.map(name => ({ name, origin: 'A' as const })),
    ...diff.onlyBConfigs.map(name => ({ name, origin: 'B' as const })),
  ];

  // 4. Generate ready-to-use merged manifest artifacts
  const manifests: MergedManifestArtifact[] = [];
  const mergedName = `${slugA}-${slugB}-unified`;

  const hasNodeDeps =
    ecoA === 'node' ||
    ecoB === 'node' ||
    mergedDeps.some(d => d.manifest.toLowerCase().endsWith('package.json'));
  const hasPythonDeps = mergedDeps.some(d => d.source === 'requirements');
  const hasGoDeps = mergedDeps.some(d => d.source === 'go');
  const hasRustDeps = mergedDeps.some(d => d.source === 'cargo');

  if (hasNodeDeps) {
    const deps: Record<string, string> = {};
    const devDeps: Record<string, string> = {};
    const peerDeps: Record<string, string> = {};
    const isNonNodeManifest = (m: string) => {
      const low = m.toLowerCase();
      return (
        low.endsWith('pyproject.toml') ||
        low.endsWith('requirements.txt') ||
        low.endsWith('cargo.toml') ||
        low.endsWith('go.mod') ||
        low.endsWith('composer.json') ||
        low.endsWith('pubspec.yaml')
      );
    };
    for (const d of mergedDeps) {
      if (isNonNodeManifest(d.manifest)) continue;
      if (d.source === 'requirements' || d.source === 'go' || d.source === 'cargo' || d.source === 'composer' || d.source === 'other') continue;
      if (d.source === 'devDependencies') {
        devDeps[d.name] = d.version;
      } else if (d.source === 'peerDependencies') {
        peerDeps[d.name] = d.version;
      } else {
        deps[d.name] = d.version;
      }
    }
    const pkgObj: Record<string, any> = {
      name: mergedName,
      version: '1.0.0',
      private: true,
      description: `Unified lossless merge of ${a.metadata.fullName} and ${b.metadata.fullName}`,
      dependencies: Object.fromEntries(Object.entries(deps).sort(([k1], [k2]) => k1.localeCompare(k2))),
      devDependencies: Object.fromEntries(Object.entries(devDeps).sort(([k1], [k2]) => k1.localeCompare(k2))),
    };
    if (Object.keys(peerDeps).length > 0) {
      pkgObj.peerDependencies = Object.fromEntries(Object.entries(peerDeps).sort(([k1], [k2]) => k1.localeCompare(k2)));
    }
    manifests.push({
      filename: isPolyglot ? `services/node-app/package.json` : 'package.json',
      language: 'json',
      content: JSON.stringify(pkgObj, null, 2),
      note: `Combines ${Object.keys(deps).length} runtime + ${Object.keys(devDeps).length} dev dependencies with zero omissions.`,
    });
  }

  if (hasPythonDeps) {
    const pyLines = mergedDeps
      .filter(d => d.source === 'requirements')
      .map(d => {
        const ver = d.version && d.version !== '*' ? d.version : '';
        const comment = d.altVersion ? `  # alt: ${d.altVersion} (${d.origin})` : `  # from: ${d.origin}`;
        return `${d.name}${ver}${comment}`;
      });
    manifests.push({
      filename: isPolyglot ? `services/python-core/requirements.txt` : 'requirements.txt',
      language: 'text',
      content: [`# Unified Python dependencies (${a.metadata.fullName} + ${b.metadata.fullName})`, ...pyLines].join('\n'),
      note: `Preserves all ${pyLines.length} Python dependencies in one manifest.`,
    });
  }

  if (hasGoDeps) {
    const goLines = mergedDeps
      .filter(d => d.source === 'go')
      .map(d => `\t${d.name} ${d.version}`);
    manifests.push({
      filename: isPolyglot ? `services/go-engine/go.mod` : 'go.mod',
      language: 'text',
      content: [`module ${mergedName}`, '', 'require (', ...goLines, ')'].join('\n'),
      note: `Preserves all ${goLines.length} Go modules.`,
    });
  }

  if (hasRustDeps) {
    const rustLines = mergedDeps
      .filter(d => d.source === 'cargo')
      .map(d => `${d.name} = "${d.version}"`);
    manifests.push({
      filename: isPolyglot ? `services/rust-core/Cargo.toml` : 'Cargo.toml',
      language: 'toml',
      content: [`[package]`, `name = "${mergedName}"`, `version = "0.1.0"`, '', '[dependencies]', ...rustLines].join('\n'),
      note: `Preserves all ${rustLines.length} Rust crates.`,
    });
  }

  if (isPolyglot) {
    manifests.push({
      filename: 'workspace.layout.yaml',
      language: 'yaml',
      content: [
        `# Polyglot Unified Monorepo Strategy`,
        `name: ${mergedName}`,
        `strategy: multi-service-monorepo`,
        `services:`,
        `  - name: ${slugA}`,
        `    ecosystem: ${ecoA}`,
        `    source: ${a.metadata.fullName}`,
        `    path: ./services/${slugA}`,
        `  - name: ${slugB}`,
        `    ecosystem: ${ecoB}`,
        `    source: ${b.metadata.fullName}`,
        `    path: ./services/${slugB}`,
        `  - name: integration-bridge`,
        `    role: API Gateway / Shared Contract / Event Bus`,
        `    path: ./packages/bridge`,
      ].join('\n'),
      note: `Both ecosystems (${ecoA.toUpperCase()} + ${ecoB.toUpperCase()}) run side-by-side without limiting either repo's capabilities.`,
    });
  }

  // Exact retention verification
  const countUniqueByName = (deps: { name: string }[]) => new Set(deps.map(d => d.name.toLowerCase())).size;
  const totalUniqueA = countUniqueByName(a.dependencies);
  const totalUniqueB = countUniqueByName(b.dependencies);
  const mergedNameSet = new Set(mergedDeps.map(d => d.name.toLowerCase()));
  const preservedA = Array.from(new Set(a.dependencies.map(d => d.name.toLowerCase()))).filter(n => mergedNameSet.has(n)).length;
  const preservedB = Array.from(new Set(b.dependencies.map(d => d.name.toLowerCase()))).filter(n => mergedNameSet.has(n)).length;

  return {
    allLanguages,
    allConfigs,
    hasTests: a.hasTests || b.hasTests,
    hasDocker: a.hasDocker || b.hasDocker,
    hasCi: a.hasCi || b.hasCi,
    isPolyglot,
    mergedDeps,
    depConflictCount: mergedDeps.filter(d => d.conflictStatus !== 'none').length,
    mergedModules,
    moduleCollisionCount: diff.sharedModules.length,
    manifests,
    retentionStats: {
      depsAPreserved: preservedA,
      depsATotal: totalUniqueA,
      depsBPreserved: preservedB,
      depsBTotal: totalUniqueB,
      modulesAPreserved: a.modules.length,
      modulesATotal: a.modules.length,
      modulesBPreserved: b.modules.length,
      modulesBTotal: b.modules.length,
    },
  };
}
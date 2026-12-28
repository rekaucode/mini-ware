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
  ComparisonDiffData
} from '../types';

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

export async function fetchRepoFileTree(owner: string, repo: string): Promise<RepoFileTree[]> {
  // Common default branch names to try
  const branches = ['main', 'master'];

  for (const branch of branches) {
    try {
      const response = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/trees/${branch}?recursive=1`);

      if (response.ok) {
        const data = await response.json();

        if (data.truncated) {
          console.warn('Warning: Repository tree is too large and was truncated by GitHub API.');
        }

        // Filter for relevant code and config files to reduce noise for the AI
        return (data.tree || []).filter((item: any) =>
          item.type === 'blob' &&
          item.path.match(/\.(js|jsx|ts|tsx|py|go|rs|java|c|cpp|h|hpp|cs|php|rb|swift|kt|dart|json|yaml|yml|toml|xml|html|css)$/i) &&
          !item.path.includes('node_modules') &&
          !item.path.includes('dist/') &&
          !item.path.includes('build/') &&
          !item.path.startsWith('.')
        );
      }

      // Handle specific GitHub API error codes
      if (response.status === 403 || response.status === 429) {
        throw new Error('GitHub API rate limit exceeded. Please try again later (usually resets in an hour).');
      }
    } catch (error: any) {
      if (error.message.includes('rate limit')) {
        throw error;
      }
      if (branch === branches[branches.length - 1]) {
        console.error('Error fetching repo tree:', error);
      }
    }
  }

  throw new Error(`Failed to fetch repository. It might be private, non-existent, or using a non-standard default branch (checked: ${branches.join(', ')}).`);
}

function formatRateLimitError(response: Response): string {
  const remaining = response.headers.get('x-ratelimit-remaining');
  const reset = response.headers.get('x-ratelimit-reset');
  if (remaining === '0' && reset) {
    const minutes = Math.max(1, Math.ceil((Number(reset) * 1000 - Date.now()) / 60000));
    return `GitHub API rate limit exceeded. Resets in ~${minutes} minute${minutes === 1 ? '' : 's'}.`;
  }
  return 'GitHub API rate limit exceeded. Please try again later.';
}

async function fetchRawFile(owner: string, repo: string, branch: string, filePath: string): Promise<string | null> {
  try {
    const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
    const response = await fetch(`https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(branch)}/${encodedPath}`);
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

export async function fetchRepoSnapshot(owner: string, repo: string): Promise<RepoSnapshot> {
  // 1. Fetch repository metadata to resolve the true default branch & stats
  const metaResponse = await fetch(`https://api.github.com/repos/${owner}/${repo}`);
  if (metaResponse.status === 403 || metaResponse.status === 429) {
    throw new Error(formatRateLimitError(metaResponse));
  }
  if (metaResponse.status === 404) {
    throw new Error(`Repository "${owner}/${repo}" was not found or is private.`);
  }
  if (!metaResponse.ok) {
    throw new Error(`Failed to load metadata for "${owner}/${repo}" (HTTP ${metaResponse.status}).`);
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
  };

  // 2. Fetch full recursive git tree
  const branchCandidates = Array.from(new Set([defaultBranch, 'main', 'master']));
  let rawTree: any[] = [];
  let resolvedBranch = defaultBranch;
  let truncated = false;
  let treeOk = false;

  for (const branch of branchCandidates) {
    const treeRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`);
    if (treeRes.ok) {
      const treeJson = await treeRes.json();
      rawTree = Array.isArray(treeJson.tree) ? treeJson.tree : [];
      truncated = Boolean(treeJson.truncated);
      resolvedBranch = branch;
      treeOk = true;
      break;
    }
    if (treeRes.status === 403 || treeRes.status === 429) {
      throw new Error(formatRateLimitError(treeRes));
    }
  }

  if (!treeOk) {
    throw new Error(`Could not fetch file tree for "${owner}/${repo}".`);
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

  return {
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
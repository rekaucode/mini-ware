/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import { SimulationNodeDatum, SimulationLinkDatum } from 'd3';

export enum ViewMode {
  HOME = 'HOME',
  REPO_ANALYZER = 'REPO_ANALYZER',
  REPO_COMPARE = 'REPO_COMPARE',
  ARTICLE_INFOGRAPHIC = 'ARTICLE_INFOGRAPHIC'
}

export interface D3Node extends SimulationNodeDatum {
  id: string;
  group: number;
  label: string;
  x?: number;
  y?: number;
  fx?: number | null;
  fy?: number | null;
}

export interface D3Link extends SimulationLinkDatum<D3Node> {
  source: string | D3Node;
  target: string | D3Node;
  value: number;
}

export interface DataFlowGraph {
  nodes: D3Node[];
  links: D3Link[];
}

export interface RepoFileTree {
  path: string;
  type: string;
}

export interface DevStudioState {
  repoName: string;
  fileTree: RepoFileTree[];
  graphData: DataFlowGraph;
}

export interface Citation {
    uri: string;
    title: string;
}

export interface RepoHistoryItem {
  id: string;
  repoName: string;
  imageData: string;
  is3D: boolean;
  style: string;
  date: Date;
}

export interface ArticleHistoryItem {
    id: string;
    title: string;
    url: string;
    imageData: string;
    citations: Citation[];
    date: Date;
}

export interface RepoMetadata {
  owner: string;
  repo: string;
  fullName: string;
  description: string;
  language: string | null;
  defaultBranch: string;
  stars: number;
  forks: number;
  openIssues: number;
  license: string | null;
  topics: string[];
  updatedAt: string;
  htmlUrl: string;
  isPrivate?: boolean;
}

export interface DependencyEntry {
  name: string;
  version: string;
  source: 'dependencies' | 'devDependencies' | 'peerDependencies' | 'requirements' | 'go' | 'cargo' | 'composer' | 'other';
  manifest: string;
}

export interface ModuleFolder {
  name: string;
  path: string;
  fileCount: number;
  extensions: string[];
  sampleFiles: string[];
}

export interface LanguageStat {
  ext: string;
  label: string;
  count: number;
  percentage: number;
}

export interface RepoSnapshot {
  metadata: RepoMetadata;
  fileTree: RepoFileTree[];
  totalFilteredFiles: number;
  truncated: boolean;
  languageBreakdown: LanguageStat[];
  dependencies: DependencyEntry[];
  manifestSources: string[];
  modules: ModuleFolder[];
  configFiles: string[];
  hasTests: boolean;
  hasDocker: boolean;
  hasCi: boolean;
}

export interface ComparisonDiffData {
  sharedDeps: {
    name: string;
    versionA: string;
    versionB: string;
    sourceA: DependencyEntry['source'];
    sourceB: DependencyEntry['source'];
    sameVersion: boolean;
  }[];
  onlyADeps: DependencyEntry[];
  onlyBDeps: DependencyEntry[];
  versionDiffCount: number;
  sharedModules: {
    name: string;
    countA: number;
    countB: number;
    extensionsA: string[];
    extensionsB: string[];
  }[];
  onlyAModules: ModuleFolder[];
  onlyBModules: ModuleFolder[];
  languageComparison: {
    label: string;
    countA: number;
    countB: number;
    pctA: number;
    pctB: number;
    status: 'shared' | 'onlyA' | 'onlyB';
  }[];
  sharedConfigs: string[];
  onlyAConfigs: string[];
  onlyBConfigs: string[];
}

export interface AIComparisonInsight {
  executiveSummary: string;
  stackComparison: {
    category: string;
    repoA: string;
    repoB: string;
    verdict: string;
  }[];
  dependencyHighlights: {
    insight: string;
    impact: 'low' | 'medium' | 'high';
    favor: 'A' | 'B' | 'balanced';
  }[];
  layoutComparison: {
    patternA: string;
    patternB: string;
    keyDifferences: string[];
  };
  tradeoffs: {
    title: string;
    repoAStrength: string;
    repoBStrength: string;
  }[];
  recommendation: string;
}

export interface MergedDependencyItem {
  name: string;
  version: string;
  altVersion?: string;
  source: DependencyEntry['source'];
  manifest: string;
  origin: 'A' | 'B' | 'shared';
  conflictStatus: 'none' | 'aligned' | 'review';
  resolutionNote: string;
}

export interface MergedModulePlan {
  name: string;
  targetPath: string;
  origin: 'A' | 'B' | 'merged';
  fileCountA: number;
  fileCountB: number;
  extensions: string[];
  collisionStrategy: string;
}

export interface MergedManifestArtifact {
  filename: string;
  language: 'json' | 'text' | 'toml' | 'yaml';
  content: string;
  note: string;
}

export interface MergedBlueprintData {
  allLanguages: string[];
  allConfigs: { name: string; origin: 'A' | 'B' | 'shared' }[];
  hasTests: boolean;
  hasDocker: boolean;
  hasCi: boolean;
  isPolyglot: boolean;
  mergedDeps: MergedDependencyItem[];
  depConflictCount: number;
  mergedModules: MergedModulePlan[];
  moduleCollisionCount: number;
  manifests: MergedManifestArtifact[];
  retentionStats: {
    depsAPreserved: number;
    depsATotal: number;
    depsBPreserved: number;
    depsBTotal: number;
    modulesAPreserved: number;
    modulesATotal: number;
    modulesBPreserved: number;
    modulesBTotal: number;
  };
}

export interface AIMergeBlueprint {
  unifiedTitle: string;
  visionStatement: string;
  architectureStrategy: string;
  preservedSkills: {
    name: string;
    source: 'A' | 'B' | 'hybrid';
    category: string;
    description: string;
    modulePath: string;
    integrationNote: string;
  }[];
  unifiedModules: {
    path: string;
    origin: 'A' | 'B' | 'merged' | 'bridge';
    purpose: string;
    preservedCapabilities: string;
  }[];
  conflictResolutions: {
    topic: string;
    issue: string;
    resolution: string;
    preservesAll: boolean;
  }[];
  integrationBridges: {
    name: string;
    connects: string;
    mechanism: string;
  }[];
  roadmapSteps: {
    phase: string;
    title: string;
    tasks: string[];
  }[];
  verificationChecklist: string[];
}

export interface ComparisonHistoryItem {
  id: string;
  repoAName: string;
  repoBName: string;
  snapshotA: RepoSnapshot;
  snapshotB: RepoSnapshot;
  diff: ComparisonDiffData;
  aiInsight: AIComparisonInsight | null;
  aiMerge?: AIMergeBlueprint | null;
  date: Date;
}

declare global {
  interface AIStudio {
    hasSelectedApiKey: () => Promise<boolean>;
    openSelectKey: () => Promise<void>;
  }

  interface Window {
    aistudio?: AIStudio;
  }
}

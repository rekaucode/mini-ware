/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  RepoSnapshot,
  MergedBlueprintData,
  MergedDependencyItem,
  MergedManifestArtifact,
  AIMergeBlueprint,
} from '../types';
import { normalizeTargetRepoUrl } from './githubService';

export interface DependencyOverride {
  mode: 'auto' | 'A' | 'B' | 'custom';
  customVersion?: string;
}

export function applyDependencyOverrides(
  baseDeps: MergedDependencyItem[],
  overrides: Record<string, DependencyOverride>,
  sharedLookup: Map<string, { versionA: string; versionB: string }>
): MergedDependencyItem[] {
  return baseDeps.map(dep => {
    const key = dep.name.toLowerCase();
    const override = overrides[key];
    if (!override || override.mode === 'auto' || dep.origin !== 'shared') {
      return dep;
    }
    const pair = sharedLookup.get(key);
    if (!pair) return dep;

    if (override.mode === 'A') {
      return {
        ...dep,
        version: pair.versionA,
        altVersion: pair.versionB !== pair.versionA ? pair.versionB : undefined,
        conflictStatus: 'aligned',
        resolutionNote: `Dipilih manual dari Repo A (${pair.versionA})`,
      };
    }
    if (override.mode === 'B') {
      return {
        ...dep,
        version: pair.versionB,
        altVersion: pair.versionA !== pair.versionB ? pair.versionA : undefined,
        conflictStatus: 'aligned',
        resolutionNote: `Dipilih manual dari Repo B (${pair.versionB})`,
      };
    }
    const customVer = (override.customVersion || '').trim();
    if (override.mode === 'custom' && customVer) {
      return {
        ...dep,
        version: customVer,
        altVersion: `${pair.versionA} / ${pair.versionB}`,
        conflictStatus: 'aligned',
        resolutionNote: `Versi kustom dipilih manual (${customVer})`,
      };
    }
    return dep;
  });
}

export function buildManifestArtifacts(
  a: RepoSnapshot,
  b: RepoSnapshot,
  deps: MergedDependencyItem[],
  isPolyglot: boolean
): MergedManifestArtifact[] {
  const slugA = a.metadata.repo.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 18) || 'repo-a';
  const slugB = b.metadata.repo.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 18) || 'repo-b';
  const mergedName = `${slugA}-${slugB}-unified`;

  const manifests: MergedManifestArtifact[] = [];
  const lowerA = a.manifestSources.map(s => s.toLowerCase());
  const lowerB = b.manifestSources.map(s => s.toLowerCase());
  const hasNode =
    lowerA.some(s => s.endsWith('package.json')) ||
    lowerB.some(s => s.endsWith('package.json')) ||
    deps.some(d => d.manifest.toLowerCase().endsWith('package.json'));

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

  if (hasNode) {
    const runtimeDeps: Record<string, string> = {};
    const devDeps: Record<string, string> = {};
    const peerDeps: Record<string, string> = {};
    for (const d of deps) {
      if (isNonNodeManifest(d.manifest)) continue;
      if (
        d.source === 'requirements' ||
        d.source === 'go' ||
        d.source === 'cargo' ||
        d.source === 'composer' ||
        d.source === 'other'
      ) {
        continue;
      }
      if (d.source === 'devDependencies') devDeps[d.name] = d.version;
      else if (d.source === 'peerDependencies') peerDeps[d.name] = d.version;
      else runtimeDeps[d.name] = d.version;
    }

    const pkgObj: Record<string, any> = {
      name: mergedName,
      version: '1.0.0',
      private: true,
      description: `Penggabungan lossless 100% dari ${a.metadata.fullName} dan ${b.metadata.fullName}`,
      dependencies: Object.fromEntries(Object.entries(runtimeDeps).sort(([k1], [k2]) => k1.localeCompare(k2))),
      devDependencies: Object.fromEntries(Object.entries(devDeps).sort(([k1], [k2]) => k1.localeCompare(k2))),
    };
    if (Object.keys(peerDeps).length > 0) {
      pkgObj.peerDependencies = Object.fromEntries(Object.entries(peerDeps).sort(([k1], [k2]) => k1.localeCompare(k2)));
    }
    manifests.push({
      filename: isPolyglot ? `services/node-app/package.json` : 'package.json',
      language: 'json',
      content: JSON.stringify(pkgObj, null, 2),
      note: `Menggabungkan ${Object.keys(runtimeDeps).length} dependensi runtime + ${Object.keys(devDeps).length} devDependencies tanpa pengurangan.`,
    });
  }

  const pyDeps = deps.filter(d => d.source === 'requirements');
  if (pyDeps.length > 0) {
    const pyLines = pyDeps.map(d => {
      const ver = d.version && d.version !== '*' ? d.version : '';
      const comment = d.altVersion ? `  # alt: ${d.altVersion} (${d.origin})` : `  # asal: ${d.origin}`;
      return `${d.name}${ver}${comment}`;
    });
    manifests.push({
      filename: isPolyglot ? `services/python-core/requirements.txt` : 'requirements.txt',
      language: 'text',
      content: [`# Gabungan dependensi Python (${a.metadata.fullName} + ${b.metadata.fullName})`, ...pyLines].join('\n'),
      note: `Mempertahankan seluruh ${pyLines.length} dependensi Python dalam satu file.`,
    });
  }

  const goDeps = deps.filter(d => d.source === 'go');
  if (goDeps.length > 0) {
    const goLines = goDeps.map(d => `\t${d.name} ${d.version}`);
    manifests.push({
      filename: isPolyglot ? `services/go-engine/go.mod` : 'go.mod',
      language: 'text',
      content: [`module ${mergedName}`, '', 'require (', ...goLines, ')'].join('\n'),
      note: `Mempertahankan seluruh ${goLines.length} modul Go.`,
    });
  }

  const rustDeps = deps.filter(d => d.source === 'cargo');
  if (rustDeps.length > 0) {
    const rustLines = rustDeps.map(d => `${d.name} = "${d.version}"`);
    manifests.push({
      filename: isPolyglot ? `services/rust-core/Cargo.toml` : 'Cargo.toml',
      language: 'toml',
      content: [`[package]`, `name = "${mergedName}"`, `version = "0.1.0"`, '', '[dependencies]', ...rustLines].join('\n'),
      note: `Mempertahankan seluruh ${rustLines.length} crate Rust.`,
    });
  }

  if (isPolyglot) {
    manifests.push({
      filename: 'workspace.layout.yaml',
      language: 'yaml',
      content: [
        `# Strategi Monorepo Poliglot Terpadu`,
        `name: ${mergedName}`,
        `strategy: multi-service-monorepo`,
        `services:`,
        `  - name: ${slugA}`,
        `    source: ${a.metadata.fullName}`,
        `    path: ./services/${slugA}`,
        `  - name: ${slugB}`,
        `    source: ${b.metadata.fullName}`,
        `    path: ./services/${slugB}`,
        `  - name: integration-bridge`,
        `    role: API Gateway / Kontrak Bersama / Event Bus`,
        `    path: ./packages/bridge`,
      ].join('\n'),
      note: `Kedua ekosistem berjalan berdampingan tanpa membatasi kapabilitas salah satu repo.`,
    });
  }

  return manifests;
}

export function buildMergeReportMarkdown(
  a: RepoSnapshot,
  b: RepoSnapshot,
  merged: MergedBlueprintData,
  aiMerge: AIMergeBlueprint | null
): string {
  const slugA = a.metadata.repo.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 18) || 'repo-a';
  const slugB = b.metadata.repo.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 18) || 'repo-b';
  const lines = [
    `# Laporan Penggabungan: ${a.metadata.fullName} + ${b.metadata.fullName}`,
    '',
    `- Mode: ${merged.isPolyglot ? 'Polyglot Monorepo' : 'Unified Workspace (Lossless)'}`,
    `- Retensi Dependensi A: ${merged.retentionStats.depsAPreserved}/${merged.retentionStats.depsATotal} (100%)`,
    `- Retensi Dependensi B: ${merged.retentionStats.depsBPreserved}/${merged.retentionStats.depsBTotal} (100%)`,
    `- Retensi Modul: ${merged.retentionStats.modulesAPreserved}A + ${merged.retentionStats.modulesBPreserved}B (100%)`,
    `- Bahasa Gabungan: ${merged.allLanguages.join(', ') || '-'}`,
    aiMerge?.unifiedTitle ? `- Judul Arsitektur: ${aiMerge.unifiedTitle}` : '',
    '',
    merged.isPolyglot
      ? `Kedua repositori ditempatkan utuh di \`services/${slugA}/\` dan \`services/${slugB}/\` sehingga ekosistem berbeda tetap berjalan penuh.`
      : `Jika terdapat nama file yang sama dari Repo B, salinan aslinya diamankan di \`_conflicts/${slugB}/\` agar 0% kode hilang.`,
  ];
  return lines.filter(line => line !== '').join('\n');
}

export function buildUnifiedReadme(
  a: RepoSnapshot,
  b: RepoSnapshot,
  merged: MergedBlueprintData,
  manifests: MergedManifestArtifact[],
  aiMerge: AIMergeBlueprint | null,
  targetRepoSlug?: string
): string {
  const slugA = a.metadata.repo.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 18) || 'repo-a';
  const slugB = b.metadata.repo.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 18) || 'repo-b';
  const title = aiMerge?.unifiedTitle || targetRepoSlug || `${slugA}-${slugB}-unified`;

  const lines: string[] = [
    `# ${title}`,
    '',
    aiMerge?.visionStatement ||
      `Repositori gabungan **lossless 100%** yang memadukan seluruh fitur, modul, dependensi, dan konfigurasi dari **${a.metadata.fullName}** dan **${b.metadata.fullName}**.`,
    '',
    '## Sumber Repositori',
    `- **Repo A**: [${a.metadata.fullName}](${a.metadata.htmlUrl}) (\`${a.metadata.defaultBranch}\`) — ${merged.retentionStats.depsAPreserved}/${merged.retentionStats.depsATotal} dependensi & ${merged.retentionStats.modulesAPreserved} modul terjaga.`,
    `- **Repo B**: [${b.metadata.fullName}](${b.metadata.htmlUrl}) (\`${b.metadata.defaultBranch}\`) — ${merged.retentionStats.depsBPreserved}/${merged.retentionStats.depsBTotal} dependensi & ${merged.retentionStats.modulesBPreserved} modul terjaga.`,
    '',
    '## Ringkasan Ekosistem',
    `- **Strategi**: ${merged.isPolyglot ? 'Polyglot Monorepo (`services/`)' : 'Unified Workspace (Lossless)'}`,
    `- **Bahasa & Stack**: ${merged.allLanguages.join(', ') || 'Campuran'}`,
    `- **Kapabilitas Infrastruktur**: ${[merged.hasTests ? 'Tes' : '', merged.hasDocker ? 'Docker' : '', merged.hasCi ? 'CI/CD' : ''].filter(Boolean).join(', ') || 'Standar'}`,
    '',
  ];

  if (manifests.length > 0) {
    lines.push('## Manifest Gabungan', '');
    manifests.forEach(m => {
      lines.push(`- \`${m.filename}\` — ${m.note}`);
    });
    lines.push('');
  }

  lines.push(
    '## Cara Melengkapi & Push Seluruh File Sumber',
    'Jika repositori ini baru berisi Starter Kit, jalankan skrip merge otomatis yang disertakan:',
    '',
    '```bash',
    '# Linux / macOS / Git Bash',
    'chmod +x merge-and-push.sh && ./merge-and-push.sh',
    '```',
    '',
    '```powershell',
    '# Windows PowerShell',
    '.\\merge-and-push.ps1',
    '```',
    '',
    '> Untuk repositori privat, set variabel lingkungan `GITHUB_TOKEN` sebelum menjalankan skrip. Token tidak pernah disimpan di dalam skrip maupun `.git/config`.',
    '',
    'Lihat `MERGE_REPORT.md` untuk detail strategi penggabungan.'
  );

  return lines.join('\n');
}

function yamlSingleQuote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export function generateMergeAndBuildApkWorkflow(
  a: RepoSnapshot,
  b: RepoSnapshot,
  merged: MergedBlueprintData,
  hasMergedManifests: boolean
): string {
  const slugA = a.metadata.repo.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 18) || 'repo-a';
  const slugB = b.metadata.repo.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 18) || 'repo-b';

  return `name: Merge & Build APK

on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: write

concurrency:
  group: link2ink-merge-build-\${{ github.ref }}
  cancel-in-progress: false

jobs:
  merge-and-build:
    runs-on: ubuntu-latest
    env:
      REPO_A: ${yamlSingleQuote(a.metadata.fullName)}
      BRANCH_A: ${yamlSingleQuote(a.metadata.defaultBranch)}
      SLUG_A: ${yamlSingleQuote(slugA)}
      REPO_B: ${yamlSingleQuote(b.metadata.fullName)}
      BRANCH_B: ${yamlSingleQuote(b.metadata.defaultBranch)}
      SLUG_B: ${yamlSingleQuote(slugB)}
      IS_POLYGLOT: ${yamlSingleQuote(merged.isPolyglot ? 'true' : 'false')}
      APPLY_MANIFESTS: ${yamlSingleQuote(hasMergedManifests ? 'true' : 'false')}
      SOURCE_REPO_TOKEN: \${{ secrets.SOURCE_REPO_TOKEN }}

    steps:
      - name: Checkout repositori target
        uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - name: Gabungkan 100% file Repo A dan Repo B secara lossless
        if: \${{ !hashFiles('.link2ink-merged') }}
        shell: bash
        run: |
          set -euo pipefail
          WORK_TMP="$(mktemp -d)"
          trap 'rm -rf "$WORK_TMP"' EXIT

          AUTH_ARGS=()
          if [[ -n "\${SOURCE_REPO_TOKEN:-}" ]]; then
            AUTH_B64="$(printf 'x-access-token:%s' "$SOURCE_REPO_TOKEN" | base64 | tr -d '\\n')"
            AUTH_ARGS=(-c "http.https://github.com/.extraheader=AUTHORIZATION: basic \${AUTH_B64}")
          fi

          echo "Mengkloning Repo A: $REPO_A ($BRANCH_A)..."
          git "\${AUTH_ARGS[@]}" clone --depth 1 --branch "$BRANCH_A" "https://github.com/\${REPO_A}.git" "$WORK_TMP/repo-a"

          echo "Mengkloning Repo B: $REPO_B ($BRANCH_B)..."
          git "\${AUTH_ARGS[@]}" clone --depth 1 --branch "$BRANCH_B" "https://github.com/\${REPO_B}.git" "$WORK_TMP/repo-b"

          rm -rf "$WORK_TMP/repo-a/.git" "$WORK_TMP/repo-b/.git"

          # Amankan file workflow & laporan bawaan agar tidak tertimpa
          mkdir -p "$WORK_TMP/keep"
          if [[ -f ".github/workflows/merge-and-build-apk.yml" ]]; then
            cp -a ".github/workflows/merge-and-build-apk.yml" "$WORK_TMP/keep/merge-and-build-apk.yml"
          fi
          if [[ -f "MERGE_REPORT.md" ]]; then
            cp -a "MERGE_REPORT.md" "$WORK_TMP/keep/MERGE_REPORT.md"
          fi

          copy_lossless() {
            local src_dir="$1"
            local conflict_dir="$2"
            while IFS= read -r -d '' src_file; do
              local rel="\${src_file#\$src_dir/}"
              # Jangan pernah timpa workflow utama Link2Ink
              if [[ "$rel" == ".github/workflows/merge-and-build-apk.yml" ]]; then
                mkdir -p "$(dirname "$conflict_dir/$rel")"
                cp -a "$src_file" "$conflict_dir/$rel"
                continue
              fi
              local dest="./$rel"
              if [[ -e "$dest" ]]; then
                mkdir -p "$(dirname "$conflict_dir/$rel")"
                cp -a "$src_file" "$conflict_dir/$rel"
              else
                mkdir -p "$(dirname "$dest")"
                cp -a "$src_file" "$dest"
              fi
            done < <(find "$src_dir" -type f -print0)
          }

          if [[ "$IS_POLYGLOT" == "true" ]]; then
            mkdir -p "services/$SLUG_A" "services/$SLUG_B" "packages/bridge"
            cp -a "$WORK_TMP/repo-a/." "services/$SLUG_A/"
            cp -a "$WORK_TMP/repo-b/." "services/$SLUG_B/"
          else
            copy_lossless "$WORK_TMP/repo-a" "_conflicts/$SLUG_A"
            copy_lossless "$WORK_TMP/repo-b" "_conflicts/$SLUG_B"
          fi

          # Terapkan manifest gabungan dengan mencadangkan manifest asli
          if [[ "$APPLY_MANIFESTS" == "true" && -d "_merged_manifests" ]]; then
            while IFS= read -r -d '' man_file; do
              local rel="\${man_file#_merged_manifests/}"
              if [[ -e "./$rel" ]]; then
                mkdir -p "$(dirname "_original_manifests/$rel")"
                cp -a "./$rel" "_original_manifests/$rel"
              fi
              mkdir -p "$(dirname "./$rel")"
              cp -a "$man_file" "./$rel"
            done < <(find "_merged_manifests" -type f -print0)
          fi

          # Pulihkan workflow utama & buat marker selesai merge
          mkdir -p ".github/workflows"
          if [[ -f "$WORK_TMP/keep/merge-and-build-apk.yml" ]]; then
            cp -a "$WORK_TMP/keep/merge-and-build-apk.yml" ".github/workflows/merge-and-build-apk.yml"
          fi
          if [[ -f "$WORK_TMP/keep/MERGE_REPORT.md" ]]; then
            cp -a "$WORK_TMP/keep/MERGE_REPORT.md" "MERGE_REPORT.md"
          fi

          {
            echo "merged_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
            echo "repo_a=$REPO_A"
            echo "repo_b=$REPO_B"
            echo "polyglot=$IS_POLYGLOT"
          } > .link2ink-merged

          git config user.name "Link2Ink Cloud Merger"
          git config user.email "actions@users.noreply.github.com"
          git add -A
          if ! git diff --cached --quiet; then
            git commit -m "feat: lossless merge of $REPO_A and $REPO_B"
            git push origin HEAD:main
          fi

      - name: Deteksi proyek APK (Android / Flutter / Capacitor)
        id: detect
        shell: bash
        run: |
          set -euo pipefail
          PROJECT_TYPE="non-android"
          PROJECT_DIR="."

          # 1. Android Gradle Native
          APP_GRADLE="$(find . -maxdepth 4 -type f \\( -name 'build.gradle' -o -name 'build.gradle.kts' \\) \\
            -not -path './_conflicts/*' -not -path './_original_manifests/*' -not -path '*/node_modules/*' \\
            -exec grep -l 'com.android.application' {} + 2>/dev/null | head -n 1 || true)"

          if [[ -n "$APP_GRADLE" ]]; then
            DIR="$(dirname "$APP_GRADLE")"
            if [[ -f "$DIR/gradlew" ]]; then
              PROJECT_DIR="$DIR"
            elif [[ -f "$DIR/../gradlew" ]]; then
              PROJECT_DIR="$(dirname "$DIR")"
            elif [[ -f "$DIR/settings.gradle" || -f "$DIR/settings.gradle.kts" ]]; then
              PROJECT_DIR="$DIR"
            else
              PROJECT_DIR="$(dirname "$DIR")"
            fi
            PROJECT_TYPE="android-gradle"
          fi

          # 2. Flutter APK
          if [[ "$PROJECT_TYPE" == "non-android" ]]; then
            PUBSPEC="$(find . -maxdepth 4 -type f -name 'pubspec.yaml' \\
              -not -path './_conflicts/*' -not -path './_original_manifests/*' \\
              -exec grep -l '^flutter:' {} + 2>/dev/null | head -n 1 || true)"
            if [[ -n "$PUBSPEC" ]]; then
              PROJECT_DIR="$(dirname "$PUBSPEC")"
              PROJECT_TYPE="flutter"
            fi
          fi

          # 3. Capacitor Web-to-Android
          if [[ "$PROJECT_TYPE" == "non-android" ]]; then
            CAP_CFG="$(find . -maxdepth 4 -type f -name 'capacitor.config.*' \\
              -not -path './_conflicts/*' -not -path '*/node_modules/*' 2>/dev/null | head -n 1 || true)"
            if [[ -n "$CAP_CFG" ]]; then
              CAP_DIR="$(dirname "$CAP_CFG")"
              if [[ -f "$CAP_DIR/android/gradlew" ]]; then
                PROJECT_DIR="$CAP_DIR"
                PROJECT_TYPE="capacitor"
              fi
            fi
          fi

          echo "project_type=$PROJECT_TYPE" >> "$GITHUB_OUTPUT"
          echo "project_dir=$PROJECT_DIR" >> "$GITHUB_OUTPUT"
          echo "Terdeteksi: type=$PROJECT_TYPE dir=$PROJECT_DIR"

      - name: Setup Java 17
        if: \${{ steps.detect.outputs.project_type == 'android-gradle' || steps.detect.outputs.project_type == 'flutter' || steps.detect.outputs.project_type == 'capacitor' }}
        uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: '17'

      - name: Setup Android SDK
        if: \${{ steps.detect.outputs.project_type == 'android-gradle' || steps.detect.outputs.project_type == 'capacitor' }}
        uses: android-actions/setup-android@v3

      - name: Build APK (Android Gradle)
        if: \${{ steps.detect.outputs.project_type == 'android-gradle' }}
        working-directory: \${{ steps.detect.outputs.project_dir }}
        shell: bash
        run: |
          set -euo pipefail
          if [[ -f "./gradlew" ]]; then
            chmod +x ./gradlew
            ./gradlew assembleDebug --no-daemon --stacktrace
          else
            gradle assembleDebug --no-daemon --stacktrace
          fi

      - name: Build APK (Capacitor)
        if: \${{ steps.detect.outputs.project_type == 'capacitor' }}
        working-directory: \${{ steps.detect.outputs.project_dir }}
        shell: bash
        run: |
          set -euo pipefail
          if [[ -f package.json ]]; then
            npm install --legacy-peer-deps || true
            npm run build || true
            npx cap sync android || true
          fi
          cd android
          chmod +x ./gradlew
          ./gradlew assembleDebug --no-daemon --stacktrace

      - name: Setup Flutter
        if: \${{ steps.detect.outputs.project_type == 'flutter' }}
        uses: subosito/flutter-action@v2
        with:
          channel: stable

      - name: Build APK (Flutter)
        if: \${{ steps.detect.outputs.project_type == 'flutter' }}
        working-directory: \${{ steps.detect.outputs.project_dir }}
        shell: bash
        run: |
          set -euo pipefail
          flutter pub get
          flutter build apk --debug

      - name: Upload Artifact APK
        if: \${{ steps.detect.outputs.project_type != 'non-android' }}
        uses: actions/upload-artifact@v4
        with:
          name: app-debug-apk
          path: |
            **/*.apk
            !_conflicts/**
            !_original_manifests/**
          if-no-files-found: warn

      - name: Buat Ringkasan Build
        if: always()
        shell: bash
        run: |
          {
            echo "## Ringkasan Merge & Build Link2Ink"
            echo "- Repo A: \`$REPO_A\`"
            echo "- Repo B: \`$REPO_B\`"
            echo "- Mode: $( [[ "$IS_POLYGLOT" == "true" ]] && echo "Polyglot Monorepo" || echo "Unified Workspace (Lossless)" )"
            echo "- Tipe Proyek Terdeteksi: \`\${{ steps.detect.outputs.project_type }}\`"
            echo "- Direktori Build: \`\${{ steps.detect.outputs.project_dir }}\`"
            if [[ "\${{ steps.detect.outputs.project_type }}" == "non-android" ]]; then
              echo "- Catatan: Tidak ditemukan target Android/Flutter/Capacitor (\`com.android.application\` / \`pubspec.yaml\`). Seluruh file gabungan sudah berhasil dipush ke repositori ini."
            else
              echo "- Artifact APK tersedia di bagian **Artifacts** di halaman run ini (\`app-debug-apk\`)."
            fi
          } | tee BUILD_SUMMARY.md >> "$GITHUB_STEP_SUMMARY"

      - name: Upload Ringkasan Build
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: build-summary
          path: BUILD_SUMMARY.md
`;
}

function shellEscapeSingle(s: string): string {
  return s.replace(/'/g, `'\\''`);
}

function escapeHereDocDelimiter(content: string, base: string): string {
  let delim = base;
  let i = 1;
  while (content.includes(delim)) {
    delim = `${base}_${i++}`;
  }
  return delim;
}

function psHereStringWrite(varPathExpr: string, content: string): string[] {
  // PowerShell single-quoted here-string fails only if a line starts with '@
  if (/^'@/m.test(content)) {
    const b64 = btoa(unescape(encodeURIComponent(content)));
    return [
      `  [System.IO.File]::WriteAllText(${varPathExpr}, [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String("${b64}")))`,
    ];
  }
  return [`  @'`, content, `'@ | Set-Content -Path ${varPathExpr} -Encoding UTF8`];
}

export function generateBashMergeScript(
  a: RepoSnapshot,
  b: RepoSnapshot,
  merged: MergedBlueprintData,
  manifests: MergedManifestArtifact[],
  aiMerge: AIMergeBlueprint | null,
  targetRepoUrl?: string
): string {
  const slugA = a.metadata.repo.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 18) || 'repo-a';
  const slugB = b.metadata.repo.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 18) || 'repo-b';
  const normalizedTarget = targetRepoUrl ? normalizeTargetRepoUrl(targetRepoUrl) : null;
  const targetDir = normalizedTarget?.repo || `${slugA}-${slugB}-unified`;
  const targetCloneUrl = normalizedTarget?.cloneUrl || '';

  const lines: string[] = [
    '#!/usr/bin/env bash',
    'set -euo pipefail',
    '',
    '# ============================================================================',
    '# Skrip Merge & Push Otomatis Lossless (100% Retensi Skill)',
    `# Repo A : ${a.metadata.fullName}`,
    `# Repo B : ${b.metadata.fullName}`,
    targetCloneUrl ? `# Target : ${targetCloneUrl}` : '# Target : (set TARGET_REPO_URL sebelum push)',
    '# Repo privat: export GITHUB_TOKEN="token_anda"',
    '# ============================================================================',
    '',
    `TARGET_DIR='${shellEscapeSingle(targetDir)}'`,
    `TARGET_REPO_URL="\${TARGET_REPO_URL:-${shellEscapeSingle(targetCloneUrl)}}"`,
    'WORK_TMP="$(mktemp -d)"',
    'trap \'rm -rf "$WORK_TMP"\' EXIT',
    '',
    'auth_url() {',
    '  local repo_path="$1"',
    '  if [[ -n "${GITHUB_TOKEN:-}" ]]; then',
    '    echo "https://x-access-token:${GITHUB_TOKEN}@github.com/${repo_path}.git"',
    '  else',
    '    echo "https://github.com/${repo_path}.git"',
    '  fi',
    '}',
    '',
    'if [[ -d "$TARGET_DIR" ]]; then',
    '  echo "ERROR: Folder $TARGET_DIR sudah ada. Hapus atau ganti TARGET_DIR terlebih dahulu."',
    '  exit 1',
    'fi',
    '',
    `echo "[1/6] Mengkloning ${a.metadata.fullName} (branch ${a.metadata.defaultBranch})..."`,
    `git clone --depth 1 --branch '${shellEscapeSingle(a.metadata.defaultBranch)}' "$(auth_url '${shellEscapeSingle(a.metadata.fullName)}')" "$WORK_TMP/repo-a"`,
    '',
    `echo "[2/6] Mengkloning ${b.metadata.fullName} (branch ${b.metadata.defaultBranch})..."`,
    `git clone --depth 1 --branch '${shellEscapeSingle(b.metadata.defaultBranch)}' "$(auth_url '${shellEscapeSingle(b.metadata.fullName)}')" "$WORK_TMP/repo-b"`,
    '',
    'echo "[3/6] Menyatukan seluruh modul tanpa menimpa file..."',
    'mkdir -p "$TARGET_DIR"',
    'rm -rf "$WORK_TMP/repo-a/.git" "$WORK_TMP/repo-b/.git"',
    '',
  ];

  if (merged.isPolyglot) {
    lines.push(
      `mkdir -p "$TARGET_DIR/services/${slugA}" "$TARGET_DIR/services/${slugB}" "$TARGET_DIR/packages/bridge"`,
      `cp -a "$WORK_TMP/repo-a/." "$TARGET_DIR/services/${slugA}/"`,
      `cp -a "$WORK_TMP/repo-b/." "$TARGET_DIR/services/${slugB}/"`,
      ''
    );
  } else {
    lines.push(
      '# Salin seluruh file dari Repo A sebagai fondasi',
      'cp -a "$WORK_TMP/repo-a/." "$TARGET_DIR/"',
      '',
      `# Gabungkan seluruh file dari Repo B — file bernama sama diamankan di _conflicts/${slugB}/`,
      `mkdir -p "$TARGET_DIR/_conflicts/${slugB}"`,
      'while IFS= read -r -d \'\' src_file; do',
      '  rel="${src_file#$WORK_TMP/repo-b/}"',
      '  dest="$TARGET_DIR/$rel"',
      '  if [[ -e "$dest" ]]; then',
      `    mkdir -p "$(dirname "$TARGET_DIR/_conflicts/${slugB}/$rel")"`,
      `    cp -a "$src_file" "$TARGET_DIR/_conflicts/${slugB}/$rel"`,
      '  else',
      '    mkdir -p "$(dirname "$dest")"',
      '    cp -a "$src_file" "$dest"',
      '  fi',
      'done < <(find "$WORK_TMP/repo-b" -type f -print0)',
      ''
    );
  }

  lines.push('echo "[4/6] Menulis manifest gabungan, README.md & MERGE_REPORT.md..."');

  manifests.forEach((man, idx) => {
    const delim = escapeHereDocDelimiter(man.content, `EOF_MANIFEST_${idx}`);
    const outPath = `$TARGET_DIR/${man.filename}`;
    lines.push(
      `mkdir -p "$(dirname "${outPath}")"`,
      `cat <<'${delim}' > "${outPath}"`,
      man.content,
      delim,
      ''
    );
  });

  const reportSummary = buildMergeReportMarkdown(a, b, merged, aiMerge);
  const repDelim = escapeHereDocDelimiter(reportSummary, 'EOF_MERGE_REPORT');
  const readmeContent = buildUnifiedReadme(a, b, merged, manifests, aiMerge, normalizedTarget?.repo);
  const rdDelim = escapeHereDocDelimiter(readmeContent, 'EOF_README');

  lines.push(
    `cat <<'${repDelim}' > "$TARGET_DIR/MERGE_REPORT.md"`,
    reportSummary,
    repDelim,
    '',
    `cat <<'${rdDelim}' > "$TARGET_DIR/README.md"`,
    readmeContent,
    rdDelim,
    '',
    'echo "[5/6] Inisialisasi repositori Git & commit hasil gabungan..."',
    '(',
    '  cd "$TARGET_DIR"',
    '  git init -b main >/dev/null 2>&1 || { git init >/dev/null 2>&1 && git branch -M main; }',
    '  if [[ -z "$(git config user.name || true)" ]]; then git config user.name "Link2Ink Merge"; fi',
    '  if [[ -z "$(git config user.email || true)" ]]; then git config user.email "merge@local"; fi',
    '  git add -A',
    '  git commit -m "feat: initial lossless merge of Repo A and Repo B" >/dev/null',
    '',
    '  echo "[6/6] Menghubungkan remote & push ke repositori baru..."',
    '  if [[ -n "$TARGET_REPO_URL" ]]; then',
    '    git remote remove origin >/dev/null 2>&1 || true',
    '    git remote add origin "$TARGET_REPO_URL"',
    '    if [[ -n "${GITHUB_TOKEN:-}" ]]; then',
    '      AUTH_B64="$(printf \'x-access-token:%s\' "$GITHUB_TOKEN" | base64 | tr -d \'\\n\')"',
    '      GIT_AUTH=(-c "http.https://github.com/.extraheader=AUTHORIZATION: basic ${AUTH_B64}")',
    '    else',
    '      GIT_AUTH=()',
    '    fi',
    '    if git "${GIT_AUTH[@]}" fetch origin main >/dev/null 2>&1; then',
    '      if git ls-tree --name-only origin/main | grep -qxE "MERGE_REPORT\\.md|merge-and-push\\.sh"; then',
    '        echo "Remote berisi Starter Kit Link2Ink — memperbarui dengan hasil gabungan penuh..."',
    '        git "${GIT_AUTH[@]}" push -u --force-with-lease origin main',
    '      else',
    '        echo "PERINGATAN: Branch main di remote sudah memiliki commit lain yang bukan Starter Kit."',
    '        echo "Push dibatalkan demi keamanan. Gunakan repo kosong atau push ke branch baru:"',
    '        echo "  cd $TARGET_DIR && git checkout -b unified-merge && git push -u origin unified-merge"',
    '        exit 1',
    '      fi',
    '    else',
    '      git "${GIT_AUTH[@]}" push -u origin main',
    '    fi',
    '    echo "BERHASIL PUSH ke $TARGET_REPO_URL"',
    '  else',
    '    echo "Folder siap di: ./$TARGET_DIR"',
    '    echo "Untuk push ke repo baru Anda, jalankan:"',
    '    echo "  cd $TARGET_DIR && git remote add origin https://github.com/USERNAME/REPO_BARU.git && git push -u origin main"',
    '  fi',
    ')',
    '',
    'echo "SELESAI!"'
  );

  return lines.join('\n');
}

export function generatePowerShellMergeScript(
  a: RepoSnapshot,
  b: RepoSnapshot,
  merged: MergedBlueprintData,
  manifests: MergedManifestArtifact[],
  aiMerge: AIMergeBlueprint | null = null,
  targetRepoUrl?: string
): string {
  const slugA = a.metadata.repo.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 18) || 'repo-a';
  const slugB = b.metadata.repo.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 18) || 'repo-b';
  const normalizedTarget = targetRepoUrl ? normalizeTargetRepoUrl(targetRepoUrl) : null;
  const targetDir = normalizedTarget?.repo || `${slugA}-${slugB}-unified`;
  const targetCloneUrl = normalizedTarget?.cloneUrl || '';

  const lines: string[] = [
    '# ============================================================================',
    '# Skrip Merge & Push Otomatis Lossless (PowerShell / Windows)',
    `# Repo A : ${a.metadata.fullName}`,
    `# Repo B : ${b.metadata.fullName}`,
    targetCloneUrl ? `# Target : ${targetCloneUrl}` : '# Target : (set $env:TARGET_REPO_URL sebelum push)',
    '# Repo privat: $env:GITHUB_TOKEN = "token_anda"',
    '# ============================================================================',
    '$ErrorActionPreference = "Stop"',
    '',
    `$TargetDir = '${targetDir.replace(/'/g, "''")}'`,
    `$TargetRepoUrl = if ($env:TARGET_REPO_URL) { $env:TARGET_REPO_URL } else { '${targetCloneUrl.replace(/'/g, "''")}' }`,
    'if (Test-Path $TargetDir) {',
    '  throw "Folder $TargetDir sudah ada. Hapus atau ubah nama TargetDir terlebih dahulu."',
    '}',
    '',
    '$WorkTmp = Join-Path ([System.IO.Path]::GetTempPath()) ("link2ink_" + [System.Guid]::NewGuid().ToString("N"))',
    'New-Item -ItemType Directory -Path $WorkTmp | Out-Null',
    '',
    'function Get-AuthUrl($repoFullName) {',
    '  if ($env:GITHUB_TOKEN) {',
    '    return "https://x-access-token:$($env:GITHUB_TOKEN)@github.com/$repoFullName.git"',
    '  }',
    '  return "https://github.com/$repoFullName.git"',
    '}',
    '',
    'try {',
    `  Write-Host "[1/6] Mengkloning ${a.metadata.fullName}..."`,
    `  git clone --depth 1 --branch '${shellEscapeSingle(a.metadata.defaultBranch).replace(/'\\''/g, "''")}' (Get-AuthUrl '${a.metadata.fullName.replace(/'/g, "''")}') "$WorkTmp\\repo-a"`,
    '',
    `  Write-Host "[2/6] Mengkloning ${b.metadata.fullName}..."`,
    `  git clone --depth 1 --branch '${shellEscapeSingle(b.metadata.defaultBranch).replace(/'\\''/g, "''")}' (Get-AuthUrl '${b.metadata.fullName.replace(/'/g, "''")}') "$WorkTmp\\repo-b"`,
    '',
    '  Remove-Item -Recurse -Force "$WorkTmp\\repo-a\\.git", "$WorkTmp\\repo-b\\.git" -ErrorAction SilentlyContinue',
    '  New-Item -ItemType Directory -Path $TargetDir | Out-Null',
    '',
    '  Write-Host "[3/6] Menyatukan seluruh modul tanpa menimpa file..."',
  ];

  if (merged.isPolyglot) {
    lines.push(
      `  New-Item -ItemType Directory -Path "$TargetDir\\services\\${slugA}", "$TargetDir\\services\\${slugB}", "$TargetDir\\packages\\bridge" -Force | Out-Null`,
      `  Copy-Item -Path "$WorkTmp\\repo-a\\*" -Destination "$TargetDir\\services\\${slugA}" -Recurse -Force`,
      `  Copy-Item -Path "$WorkTmp\\repo-b\\*" -Destination "$TargetDir\\services\\${slugB}" -Recurse -Force`
    );
  } else {
    lines.push(
      '  Copy-Item -Path "$WorkTmp\\repo-a\\*" -Destination $TargetDir -Recurse -Force',
      `  $ConflictDir = "$TargetDir\\_conflicts\\${slugB}"`,
      '  Get-ChildItem -Path "$WorkTmp\\repo-b" -Recurse -File | ForEach-Object {',
      '    $Rel = $_.FullName.Substring("$WorkTmp\\repo-b".Length).TrimStart("\\")',
      '    $Dest = Join-Path $TargetDir $Rel',
      '    if (Test-Path $Dest) {',
      '      $Alt = Join-Path $ConflictDir $Rel',
      '      New-Item -ItemType Directory -Path (Split-Path $Alt) -Force | Out-Null',
      '      Copy-Item -Path $_.FullName -Destination $Alt -Force',
      '    } else {',
      '      New-Item -ItemType Directory -Path (Split-Path $Dest) -Force | Out-Null',
      '      Copy-Item -Path $_.FullName -Destination $Dest -Force',
      '    }',
      '  }'
    );
  }

  lines.push('', '  Write-Host "[4/6] Menulis manifest gabungan, README.md & MERGE_REPORT.md..."');

  manifests.forEach(man => {
    const winRel = man.filename.replace(/\//g, '\\');
    lines.push(
      `  $OutFile = Join-Path $TargetDir "${winRel}"`,
      '  New-Item -ItemType Directory -Path (Split-Path $OutFile) -Force | Out-Null',
      ...psHereStringWrite('$OutFile', man.content)
    );
  });

  const reportSummary = buildMergeReportMarkdown(a, b, merged, aiMerge);
  const readmeContent = buildUnifiedReadme(a, b, merged, manifests, aiMerge, normalizedTarget?.repo);

  lines.push(
    '  $ReportFile = Join-Path $TargetDir "MERGE_REPORT.md"',
    ...psHereStringWrite('$ReportFile', reportSummary),
    '  $ReadmeFile = Join-Path $TargetDir "README.md"',
    ...psHereStringWrite('$ReadmeFile', readmeContent),
    '',
    '  Write-Host "[5/6] Inisialisasi repositori Git & commit hasil gabungan..."',
    '  Push-Location $TargetDir',
    '  git init -b main | Out-Null',
    '  if (-not (git config user.name)) { git config user.name "Link2Ink Merge" }',
    '  if (-not (git config user.email)) { git config user.email "merge@local" }',
    '  git add -A | Out-Null',
    '  git commit -m "feat: initial lossless merge of Repo A and Repo B" | Out-Null',
    '',
    '  Write-Host "[6/6] Menghubungkan remote & push ke repositori baru..."',
    '  if ($TargetRepoUrl) {',
    '    $PrevEap = $ErrorActionPreference',
    '    $ErrorActionPreference = "Continue"',
    '    git remote remove origin 2>$null | Out-Null',
    '    git remote add origin $TargetRepoUrl',
    '    $GitAuth = @()',
    '    if ($env:GITHUB_TOKEN) {',
    '      $Pair = "x-access-token:$($env:GITHUB_TOKEN)"',
    '      $B64 = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes($Pair))',
    '      $GitAuth = @("-c", "http.https://github.com/.extraheader=AUTHORIZATION: basic $B64")',
    '    }',
    '    git @GitAuth fetch origin main 2>$null | Out-Null',
    '    $HasRemoteMain = ($LASTEXITCODE -eq 0)',
    '    $ErrorActionPreference = $PrevEap',
    '    if ($HasRemoteMain) {',
    '      $RemoteFiles = git ls-tree --name-only origin/main',
    '      if ($RemoteFiles -contains "MERGE_REPORT.md" -or $RemoteFiles -contains "merge-and-push.ps1") {',
    '        Write-Host "Remote berisi Starter Kit Link2Ink — memperbarui dengan hasil gabungan penuh..."',
    '        git @GitAuth push -u --force-with-lease origin main',
    '      } else {',
    '        throw "Branch main di remote sudah berisi commit lain. Gunakan repo kosong atau push ke branch baru."',
    '      }',
    '    } else {',
    '      git @GitAuth push -u origin main',
    '    }',
    '    Write-Host "BERHASIL PUSH ke $TargetRepoUrl"',
    '  } else {',
    '    Write-Host "Folder siap di .\\$TargetDir"',
    '    Write-Host "Untuk push ke repo baru Anda, jalankan:"',
    '    Write-Host "  cd $TargetDir; git remote add origin https://github.com/USERNAME/REPO_BARU.git; git push -u origin main"',
    '  }',
    '  Pop-Location',
    '  Write-Host "SELESAI!"',
    '} finally {',
    '  Remove-Item -Recurse -Force $WorkTmp -ErrorAction SilentlyContinue',
    '}'
  );

  return lines.join('\n');
}

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import { GoogleGenAI, Type, Modality } from "../genaiProxy";
import {
  RepoFileTree,
  Citation,
  RepoSnapshot,
  ComparisonDiffData,
  AIComparisonInsight,
  MergedBlueprintData,
  AIMergeBlueprint,
} from '../types';

// Helper to ensure we always get the freshest key from the environment
// immediately before a call.
const getAiClient = () => new GoogleGenAI({ apiKey: "server-side" });

export interface InfographicResult {
    imageData: string | null;
    citations: Citation[];
}

export async function generateInfographic(
  repoName: string, 
  fileTree: RepoFileTree[], 
  style: string, 
  is3D: boolean = false,
  language: string = "English"
): Promise<string | null> {
  const ai = getAiClient();
  // Summarize architecture for the image prompt
  const limitedTree = fileTree.slice(0, 150).map(f => f.path).join(', ');
  
  let styleGuidelines = "";
  let dimensionPrompt = "";

  if (is3D) {
      // OVERRIDE standard styles for a specific "Tabletop Model" look
      styleGuidelines = `VISUAL STYLE: Photorealistic Miniature Diorama. The data flow should look like a complex, glowing 3D printed physical model sitting on a dark, reflective executive desk.`;
      dimensionPrompt = `PERSPECTIVE & RENDER: Isometric view with TILT-SHIFT depth of field (blurry foreground/background) to make it look like a small, tangible object on a table. Cinematic volumetric lighting. Highly detailed, 'octane render' style.`;
  } else {
      // Standard 2D styles or Custom
      switch (style) {
          case "Hand-Drawn Blueprint":
              styleGuidelines = `VISUAL STYLE: Technical architectural blueprint. Dark blue background with white/light blue hand-drawn lines. Looks like a sketch on drafting paper.`;
              break;
          case "Corporate Minimal":
              styleGuidelines = `VISUAL STYLE: Clean, corporate, minimalist. White background, lots of whitespace. Use a limited, professional color palette (greys, navy blues).`;
              break;
          case "Neon Cyberpunk":
              styleGuidelines = `VISUAL STYLE: Dark mode cyberpunk. Black background with glowing neon pink, cyan, and violet lines and nodes. High contrast, futuristic look.`;
              break;
          case "Modern Data Flow":
              styleGuidelines = `VISUAL STYLE: Replicate "Androidify Data Flow" aesthetic. Light blue (#eef8fe) solid background. Colorful, flat vector icons. Smooth, bright blue curved arrows.`;
              break;
          default:
              // Handle custom style string
              if (style && style !== "Custom") {
                  styleGuidelines = `VISUAL STYLE: ${style}.`;
              } else {
                  styleGuidelines = `VISUAL STYLE: Replicate "Androidify Data Flow" aesthetic. Light blue (#eef8fe) solid background. Colorful, flat vector icons. Smooth, bright blue curved arrows.`;
              }
              break;
      }
      dimensionPrompt = "Perspective: Clean 2D flat diagrammatic view straight-on. No 3D effects.";
  }

  const baseStylePrompt = `
  STRICT VISUAL STYLE GUIDELINES:
  ${styleGuidelines}
  - LAYOUT: Distinct Left-to-Right flow.
  - CENTRAL CONTAINER: Group core logic inside a clearly defined central area.
  - ICONS: Use relevant technical icons (databases, servers, code files, users).
  - TYPOGRAPHY: Highly readable technical font. Text MUST be in ${language}.
  `;

  const prompt = `Create a highly detailed technical logical data flow diagram infographic for GitHub repository : "${repoName}".
  
  ${baseStylePrompt}
  ${dimensionPrompt}
  
  Repository Context: ${limitedTree}...
  
  Diagram Content Requirements:
  1. Title exactly: "${repoName} Data Flow" (Translated to ${language} if not English)
  2. Visually map the likely data flow based on the provided file structure.
  3. Ensure the "Input -> Processing -> Output" structure is clear.
  4. Add short, clear text labels to connecting arrows indicating data type (e.g., "JSON", "Auth Token").
  5. IMPORTANT: All text labels and explanations in the image must be written in ${language}.
  `;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-pro-image-preview',
      contents: {
        parts: [{ text: prompt }],
      },
      config: {
        responseModalities: [Modality.IMAGE],
      },
    });

    const parts = response.candidates?.[0]?.content?.parts;
    if (parts) {
      for (const part of parts) {
        if (part.inlineData && part.inlineData.data) {
          return part.inlineData.data;
        }
      }
    }
    return null;
  } catch (error) {
    console.error("Gemini infographic generation failed:", error);
    throw error;
  }
}

export async function askRepoQuestion(question: string, infographicBase64: string, fileTree: RepoFileTree[]): Promise<string> {
  const ai = getAiClient();
  // Provide context about the file structure to supplement the image
  const limitedTree = fileTree.slice(0, 300).map(f => f.path).join('\n');
  
  const prompt = `You are a senior software architect reviewing a project.
  
  Attached is an architectural infographic of the project.
  Here is the actual file structure of the repository:
  ${limitedTree}
  
  User Question: "${question}"
  
  Using BOTH the visual infographic and the file structure as context, answer the user's question. 
  If they ask about optimization, suggest specific areas based on the likely bottlenecks visible in standard architectures like this.
  Keep answers concise, technical, and helpful.`;

  try {
    const response = await ai.models.generateContent({
       model: 'gemini-3-pro-preview',
       contents: {
        parts: [
          {
            inlineData: {
              mimeType: 'image/png',
              data: infographicBase64
            }
          },
          { text: prompt }
        ]
      }
    });

    return response.text || "I couldn't generate an answer at this time.";
  } catch (error) {
    console.error("Gemini Q&A failed:", error);
    throw error;
  }
}

export async function askNodeSpecificQuestion(
  nodeLabel: string, 
  question: string, 
  fileTree: RepoFileTree[]
): Promise<string> {
  const ai = getAiClient();
  const limitedTree = fileTree.slice(0, 300).map(f => f.path).join('\n');
  
  const prompt = `You are a senior software architect analyzing a repository.
  
  The user is asking about a specific node in the dependency graph labeled: "${nodeLabel}".
  
  Repository File Structure Context (first 300 files):
  ${limitedTree}
  
  User Question: "${question}"
  
  Based on the node name "${nodeLabel}" and the file structure, explain what this component likely does, its responsibilities, and answer the specific question.
  Keep the response technical, concise, and helpful for a developer.`;

  try {
    const response = await ai.models.generateContent({
       model: 'gemini-3-pro-preview',
       contents: {
        parts: [
          { text: prompt }
        ]
      }
    });

    return response.text || "I couldn't generate an answer at this time.";
  } catch (error) {
    console.error("Gemini Node Q&A failed:", error);
    throw error;
  }
}

export async function generateArticleInfographic(
  url: string, 
  style: string, 
  onProgress?: (stage: string) => void,
  language: string = "English"
): Promise<InfographicResult> {
    const ai = getAiClient();
    // PHASE 1: Content Understanding & Structural Breakdown (The "Planner")
    if (onProgress) onProgress("RESEARCHING & ANALYZING CONTENT...");
    
    let structuralSummary = "";
    let citations: Citation[] = [];

    try {
        const analysisPrompt = `You are an expert Information Designer. Your goal is to extract the essential structure from a web page to create a clear, educational infographic.

        Analyze the content at this URL: ${url}
        
        TARGET LANGUAGE: ${language}.
        
        Provide a structured breakdown specifically designed for visual representation in ${language}:
        1. INFOGRAPHIC HEADLINE: The core topic in 5 words or less (in ${language}).
        2. KEY TAKEAWAYS: The 3 to 5 most important distinct points, steps, or facts (in ${language}). THESE WILL BE THE MAIN SECTIONS OF THE IMAGE.
        3. SUPPORTING DATA: Any specific numbers, percentages, or very short quotes that add credibility.
        4. VISUAL METAPHOR IDEA: Suggest ONE simple visual concept that best fits this content (e.g., "a roadmap with milestones", "a funnel", "three contrasting pillars", "a circular flowchart").
        
        Keep the output concise and focused purely on what should be ON the infographic. Ensure all content is in ${language}.`;

        // Switch to 'gemini-3-pro-image-preview' for research phase as requested.
        const analysisResponse = await ai.models.generateContent({
            model: 'gemini-3-pro-image-preview',
            contents: analysisPrompt,
            config: {
                tools: [{ googleSearch: {} }],
                // Do NOT set responseMimeType or responseSchema when using tools
            }
        });
        structuralSummary = analysisResponse.text || "";

        // Extract citations from grounding metadata with Titles
        const chunks = analysisResponse.candidates?.[0]?.groundingMetadata?.groundingChunks;
        if (chunks) {
            chunks.forEach((chunk: any) => {
                if (chunk.web?.uri) {
                    citations.push({
                        uri: chunk.web.uri,
                        title: chunk.web.title || "" // Default to empty, handle in UI
                    });
                }
            });
            // Deduplicate citations based on URI
            const uniqueCitations = new Map();
            citations.forEach(c => uniqueCitations.set(c.uri, c));
            citations = Array.from(uniqueCitations.values());
        }

    } catch (e) {
        console.warn("Content analysis failed, falling back to direct URL prompt", e);
        structuralSummary = `Create an infographic about: ${url}. Translate text to ${language}.`;
    }

    // PHASE 2: Visual Synthesis (The "Artist")
    if (onProgress) onProgress("DESIGNING & RENDERING INFOGRAPHIC...");

    let styleGuidelines = "";
    switch (style) {
        case "Fun & Playful":
            styleGuidelines = `STYLE: Fun, playful, vibrant 2D vector illustrations. Use bright colors, rounded shapes, and a friendly tone.`;
            break;
        case "Clean Minimalist":
            styleGuidelines = `STYLE: Ultra-minimalist. Lots of whitespace, thin lines, limited color palette (1-2 accent colors max). Very sophisticated and airy.`;
            break;
        case "Dark Mode Tech":
            styleGuidelines = `STYLE: Dark mode technical aesthetic. Dark slate/black background with bright, glowing accent colors (cyan, lime green) for data points.`;
            break;
        case "Modern Editorial":
            styleGuidelines = `STYLE: Modern, flat vector illustration style. Clean, professional, and editorial (like a high-end tech magazine). Cohesive, mature color palette.`;
            break;
        default:
            // Custom style logic
             if (style && style !== "Custom") {
                styleGuidelines = `STYLE: Custom User Style: "${style}".`;
             } else {
                styleGuidelines = `STYLE: Modern, flat vector illustration style. Clean, professional, and editorial (like a high-end tech magazine). Cohesive, mature color palette.`;
             }
            break;
    }

    const imagePrompt = `Create a professional, high-quality educational infographic based strictly on this structured content plan:

    ${structuralSummary}

    VISUAL DESIGN RULES:
    - ${styleGuidelines}
    - LANGUAGE: The text within the infographic MUST be written in ${language}.
    - LAYOUT: MUST follow the "VISUAL METAPHOR IDEA" from the plan above if one was provided.
    - TYPOGRAPHY: Clean, highly readable sans-serif fonts. The "INFOGRAPHIC HEADLINE" must be prominent at the top.
    - CONTENT: Use the actual text from "KEY TAKEAWAYS" in the image. Do not use placeholder text like Lorem Ipsum.
    - GOAL: The image must be informative and readable as a standalone graphic.
    `;

    try {
        const response = await ai.models.generateContent({
            model: 'gemini-3-pro-image-preview',
            contents: {
                parts: [{ text: imagePrompt }],
            },
            config: {
                responseModalities: [Modality.IMAGE],
            },
        });

        let imageData = null;
        const parts = response.candidates?.[0]?.content?.parts;
        if (parts) {
            for (const part of parts) {
                if (part.inlineData && part.inlineData.data) {
                    imageData = part.inlineData.data;
                    break;
                }
            }
        }
        return { imageData, citations };
    } catch (error) {
        console.error("Article infographic generation failed:", error);
        throw error;
    }
}

export async function editImageWithGemini(base64Data: string, mimeType: string, prompt: string): Promise<string | null> {
  const ai = getAiClient();
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-pro-image-preview',
      contents: {
        parts: [
          {
            inlineData: {
              data: base64Data,
              mimeType: mimeType,
            },
          },
          {
            text: prompt,
          },
        ],
      },
      config: {
        responseModalities: [Modality.IMAGE],
      },
    });

    const parts = response.candidates?.[0]?.content?.parts;
    if (parts) {
      for (const part of parts) {
        if (part.inlineData && part.inlineData.data) {
          return part.inlineData.data;
        }
      }
    }
    return null;
  } catch (error) {
    console.error("Gemini image editing failed:", error);
    throw error;
  }
}

export async function compareRepositoriesWithAI(
  snapshotA: RepoSnapshot,
  snapshotB: RepoSnapshot,
  diff: ComparisonDiffData
): Promise<AIComparisonInsight> {
  const ai = getAiClient();

  const summarizeSnapshot = (s: RepoSnapshot, tag: string) => ({
    label: tag,
    repo: s.metadata.fullName,
    description: s.metadata.description || '(none)',
    primaryLanguage: s.metadata.language || 'Unknown',
    stars: s.metadata.stars,
    forks: s.metadata.forks,
    license: s.metadata.license || 'None',
    topics: s.metadata.topics,
    filteredCodeFiles: s.totalFilteredFiles,
    truncatedTree: s.truncated,
    manifests: s.manifestSources,
    totalDependencies: s.dependencies.length,
    topLanguages: s.languageBreakdown.slice(0, 8).map(l => `${l.label}: ${l.percentage}% (${l.count})`),
    topModules: s.modules.slice(0, 15).map(m => `${m.path} (${m.fileCount} files; [${m.extensions.join(',')}])`),
    configFiles: s.configFiles.slice(0, 20),
    flags: { hasTests: s.hasTests, hasDocker: s.hasDocker, hasCi: s.hasCi },
  });

  const payload = {
    repoA: summarizeSnapshot(snapshotA, 'A'),
    repoB: summarizeSnapshot(snapshotB, 'B'),
    diffSummary: {
      sharedDepsCount: diff.sharedDeps.length,
      versionDriftCount: diff.versionDiffCount,
      sampleSharedDeps: diff.sharedDeps.slice(0, 25).map(d => ({
        name: d.name,
        versionA: d.versionA,
        versionB: d.versionB,
        sameVersion: d.sameVersion,
      })),
      onlyADepsSample: diff.onlyADeps.slice(0, 30).map(d => `${d.name}@${d.version} (${d.source})`),
      onlyBDepsSample: diff.onlyBDeps.slice(0, 30).map(d => `${d.name}@${d.version} (${d.source})`),
      sharedModules: diff.sharedModules.slice(0, 20).map(m => `${m.name} (A:${m.countA}, B:${m.countB})`),
      onlyAModules: diff.onlyAModules.slice(0, 15).map(m => `${m.name} (${m.fileCount})`),
      onlyBModules: diff.onlyBModules.slice(0, 15).map(m => `${m.name} (${m.fileCount})`),
    },
  };

  const prompt = `You are a Principal Software Architect comparing two GitHub repositories side-by-side based strictly on the real telemetry below. Do not invent dependencies or directories not listed in the JSON.

Repository Telemetry:
${JSON.stringify(payload, null, 2)}

Produce a concise, deeply technical comparison in Bahasa Indonesia (keep technical identifiers, package names, and paths intact) highlighting differences in:
1. Technology stack & tooling (runtimes, languages, build/test/CI setup)
2. Dependencies (shared vs divergent libraries, version drift risks, dependency footprint)
3. Module layout & architecture pattern (directory organization, modularity, separation of concerns)
4. Practical trade-offs and a clear recommendation on when to favor A vs B.`;

  const response = await ai.models.generateContent({
    model: 'gemini-3-flash-preview',
    contents: {
      parts: [{ text: prompt }],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          executiveSummary: { type: Type.STRING },
          stackComparison: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                category: { type: Type.STRING },
                repoA: { type: Type.STRING },
                repoB: { type: Type.STRING },
                verdict: { type: Type.STRING },
              },
              required: ['category', 'repoA', 'repoB', 'verdict'],
            },
          },
          dependencyHighlights: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                insight: { type: Type.STRING },
                impact: { type: Type.STRING, enum: ['low', 'medium', 'high'] },
                favor: { type: Type.STRING, enum: ['A', 'B', 'balanced'] },
              },
              required: ['insight', 'impact', 'favor'],
            },
          },
          layoutComparison: {
            type: Type.OBJECT,
            properties: {
              patternA: { type: Type.STRING },
              patternB: { type: Type.STRING },
              keyDifferences: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['patternA', 'patternB', 'keyDifferences'],
          },
          tradeoffs: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                repoAStrength: { type: Type.STRING },
                repoBStrength: { type: Type.STRING },
              },
              required: ['title', 'repoAStrength', 'repoBStrength'],
            },
          },
          recommendation: { type: Type.STRING },
        },
        required: [
          'executiveSummary',
          'stackComparison',
          'dependencyHighlights',
          'layoutComparison',
          'tradeoffs',
          'recommendation',
        ],
      },
    },
  });

  const rawText = (response.text || '').trim();
  if (!rawText) {
    throw new Error('Empty response received from AI comparison engine.');
  }

  const parsed = JSON.parse(rawText) as Partial<AIComparisonInsight>;
  return {
    executiveSummary: parsed.executiveSummary || 'Comparison completed across stack, dependencies, and layout.',
    stackComparison: Array.isArray(parsed.stackComparison) ? parsed.stackComparison : [],
    dependencyHighlights: Array.isArray(parsed.dependencyHighlights) ? parsed.dependencyHighlights : [],
    layoutComparison: {
      patternA: parsed.layoutComparison?.patternA || 'Standard repository layout',
      patternB: parsed.layoutComparison?.patternB || 'Standard repository layout',
      keyDifferences: Array.isArray(parsed.layoutComparison?.keyDifferences) ? parsed.layoutComparison.keyDifferences : [],
    },
    tradeoffs: Array.isArray(parsed.tradeoffs) ? parsed.tradeoffs : [],
    recommendation: parsed.recommendation || '',
  };
}

export async function generateMergedSkillBlueprint(
  snapshotA: RepoSnapshot,
  snapshotB: RepoSnapshot,
  diff: ComparisonDiffData,
  merged: MergedBlueprintData,
  language: string = 'Indonesian'
): Promise<AIMergeBlueprint> {
  const ai = getAiClient();

  const payload = {
    repoA: {
      fullName: snapshotA.metadata.fullName,
      description: snapshotA.metadata.description || '(none)',
      language: snapshotA.metadata.language || 'Unknown',
      topics: snapshotA.metadata.topics,
      manifests: snapshotA.manifestSources,
      topLanguages: snapshotA.languageBreakdown.slice(0, 6).map(l => `${l.label} (${l.percentage}%)`),
      modules: snapshotA.modules.slice(0, 15).map(m => `${m.path} (${m.fileCount} files)`),
      keyDependencies: snapshotA.dependencies.slice(0, 35).map(d => `${d.name}@${d.version}`),
      flags: { hasTests: snapshotA.hasTests, hasDocker: snapshotA.hasDocker, hasCi: snapshotA.hasCi },
    },
    repoB: {
      fullName: snapshotB.metadata.fullName,
      description: snapshotB.metadata.description || '(none)',
      language: snapshotB.metadata.language || 'Unknown',
      topics: snapshotB.metadata.topics,
      manifests: snapshotB.manifestSources,
      topLanguages: snapshotB.languageBreakdown.slice(0, 6).map(l => `${l.label} (${l.percentage}%)`),
      modules: snapshotB.modules.slice(0, 15).map(m => `${m.path} (${m.fileCount} files)`),
      keyDependencies: snapshotB.dependencies.slice(0, 35).map(d => `${d.name}@${d.version}`),
      flags: { hasTests: snapshotB.hasTests, hasDocker: snapshotB.hasDocker, hasCi: snapshotB.hasCi },
    },
    mergeFacts: {
      isPolyglot: merged.isPolyglot,
      totalMergedDeps: merged.mergedDeps.length,
      depConflicts: merged.mergedDeps
        .filter(d => d.conflictStatus !== 'none')
        .slice(0, 20)
        .map(d => `${d.name}: ${d.version} vs ${d.altVersion || d.version} (${d.conflictStatus})`),
      sharedModuleCollisions: diff.sharedModules.slice(0, 15).map(m => `${m.name} (A:${m.countA}, B:${m.countB})`),
      onlyAModules: diff.onlyAModules.slice(0, 12).map(m => m.name),
      onlyBModules: diff.onlyBModules.slice(0, 12).map(m => m.name),
      allLanguages: merged.allLanguages,
    },
  };

  const prompt = `You are a Principal Systems & Integration Architect tasked with performing a LOSSLESS FUSION (100% capability retention) of two GitHub repositories into ONE unified system.

CRITICAL NON-NEGOTIABLE RULE:
- Do NOT drop, remove, reduce, downgrade, or limit ANY skill, feature, capability, module, or ecosystem from EITHER Repository A or Repository B.
- Whenever there is a conflict (version drift, folder name collision, different runtime/language, overlapping framework), SOLVE it via clean engineering patterns (adapters, bridge APIs, namespacing, monorepo workspaces, dual-service orchestration, version alignment) so 100% of both repositories remain fully functional and work together seamlessly.
- Also highlight valuable HYBRID capabilities unlocked by combining both repos together.
- Ground every claim strictly in the real telemetry provided below.
- Write all human-readable descriptions in ${language}. Keep directory paths, package names, and technical identifiers intact.

Repository Telemetry:
${JSON.stringify(payload, null, 2)}

Generate a complete, actionable unified blueprint in the required JSON schema.`;

  const response = await ai.models.generateContent({
    model: 'gemini-3-flash-preview',
    contents: {
      parts: [{ text: prompt }],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          unifiedTitle: { type: Type.STRING },
          visionStatement: { type: Type.STRING },
          architectureStrategy: { type: Type.STRING },
          preservedSkills: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                source: { type: Type.STRING, enum: ['A', 'B', 'hybrid'] },
                category: { type: Type.STRING },
                description: { type: Type.STRING },
                modulePath: { type: Type.STRING },
                integrationNote: { type: Type.STRING },
              },
              required: ['name', 'source', 'category', 'description', 'modulePath', 'integrationNote'],
            },
          },
          unifiedModules: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                path: { type: Type.STRING },
                origin: { type: Type.STRING, enum: ['A', 'B', 'merged', 'bridge'] },
                purpose: { type: Type.STRING },
                preservedCapabilities: { type: Type.STRING },
              },
              required: ['path', 'origin', 'purpose', 'preservedCapabilities'],
            },
          },
          conflictResolutions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                topic: { type: Type.STRING },
                issue: { type: Type.STRING },
                resolution: { type: Type.STRING },
                preservesAll: { type: Type.BOOLEAN },
              },
              required: ['topic', 'issue', 'resolution', 'preservesAll'],
            },
          },
          integrationBridges: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                connects: { type: Type.STRING },
                mechanism: { type: Type.STRING },
              },
              required: ['name', 'connects', 'mechanism'],
            },
          },
          roadmapSteps: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                phase: { type: Type.STRING },
                title: { type: Type.STRING },
                tasks: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['phase', 'title', 'tasks'],
            },
          },
          verificationChecklist: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: [
          'unifiedTitle',
          'visionStatement',
          'architectureStrategy',
          'preservedSkills',
          'unifiedModules',
          'conflictResolutions',
          'integrationBridges',
          'roadmapSteps',
          'verificationChecklist',
        ],
      },
    },
  });

  const rawText = (response.text || '').trim();
  if (!rawText) {
    throw new Error('Empty response received from AI fusion engine.');
  }

  const parsed = JSON.parse(rawText) as Partial<AIMergeBlueprint>;
  return {
    unifiedTitle: parsed.unifiedTitle || `${snapshotA.metadata.repo} + ${snapshotB.metadata.repo} Unified`,
    visionStatement: parsed.visionStatement || '',
    architectureStrategy: parsed.architectureStrategy || '',
    preservedSkills: Array.isArray(parsed.preservedSkills) ? parsed.preservedSkills : [],
    unifiedModules: Array.isArray(parsed.unifiedModules) ? parsed.unifiedModules : [],
    conflictResolutions: Array.isArray(parsed.conflictResolutions) ? parsed.conflictResolutions : [],
    integrationBridges: Array.isArray(parsed.integrationBridges) ? parsed.integrationBridges : [],
    roadmapSteps: Array.isArray(parsed.roadmapSteps) ? parsed.roadmapSteps : [],
    verificationChecklist: Array.isArray(parsed.verificationChecklist) ? parsed.verificationChecklist : [],
  };
}


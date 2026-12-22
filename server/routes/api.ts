import express from 'express';
import multer from 'multer';
import { APP_CONFIG } from '../config.js';
import {
  createEmptyProjectState,
  deleteProject,
  deleteSourceBlob,
  getProject,
  getSourceBlobsForProject,
  listProjects,
  saveProject,
  saveSourceBlob,
} from '../db.js';
import {
  ADDITIONAL_QUESTIONS_SYSTEM_PROMPT,
  buildChatbotSystemPrompt,
  CLARIFICATION_INTERPRET_SYSTEM_PROMPT,
  FULL_ANALYSIS_SYSTEM_PROMPT,
  PROJECT_BRIEF_SYSTEM_PROMPT,
  RELATIONSHIP_REFRESH_SYSTEM_PROMPT,
  REQUEST_CONVERSATION_SYSTEM_PROMPT,
  REWRITE_QUESTION_SYSTEM_PROMPT,
  serializeProjectContext,
  SINGLE_SECTION_REGEN_SYSTEM_PROMPT,
} from '../prompts/index.js';
import { generateBriefDocx, generateBriefPdf, getExportFilename } from '../services/exportService.js';
import { processUploadedFile, validateUploadFile } from '../services/fileService.js';
import {
  generateStructuredJson,
  generateText,
  LlmServiceError,
  testAiConnection,
  transcribeAudioBase64,
  type ContentBlock,
} from '../services/llmService.js';
import {
  getAiSettingsPayload,
  persistDiscoveryResult,
  persistVerifiedModel,
  recordAiTestResult,
  removeSavedAiKey,
  resolveActiveAiConfig,
  resolveCredentialsForAction,
  saveAiSettingsConfiguration,
} from '../services/settingsService.js';
import { discoverAndVerifyModels, verifySingleModel } from '../services/modelManager.js';
import {
  AdditionalQuestionsSchema,
  ChatbotTurnSchema,
  ClarificationInterpretationSchema,
  FullAnalysisOutputSchema,
  ProjectBriefOutputSchema,
  RelationshipRefreshSchema,
  RewriteQuestionSchema,
  SingleSectionRegenSchema,
} from '../services/validationService.js';
import type {
  BriefSection,
  BriefSectionKey,
  ChatAttachmentRef,
  ChatMessage,
  ClarificationQuestion,
  ProjectSource,
  ProjectState,
  ProposedChange,
  RequirementItem,
  RequirementRelationship,
  TabId,
} from '../../shared/types.js';

export const apiRouter = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: APP_CONFIG.maxUploadBytes,
    files: APP_CONFIG.maxFilesPerUpload,
  },
});

const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024,
    files: 1,
  },
});

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function sendError(res: express.Response, err: unknown): void {
  if (err instanceof LlmServiceError) {
    res.status(err.statusCode).json({ error: err.message, code: err.code });
    return;
  }
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({
        error: `File exceeds the ${Math.round(APP_CONFIG.maxUploadBytes / (1024 * 1024))} MB size limit.`,
      });
      return;
    }
    res.status(400).json({ error: err.message });
    return;
  }
  const message = err instanceof Error ? err.message : 'Unexpected server error.';
  res.status(500).json({ error: message });
}

function nextReqCode(requirements: RequirementItem[]): string {
  let maxNum = 0;
  for (const r of requirements) {
    const match = r.code.match(/(\d+)/);
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  return `REQ-${String(maxNum + 1).padStart(3, '0')}`;
}

function nextQuestionCode(questions: ClarificationQuestion[]): string {
  let maxNum = 0;
  for (const q of questions) {
    const match = q.code.match(/(\d+)/);
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  return `Q-${String(maxNum + 1).padStart(2, '0')}`;
}

function deriveTitleFromMessage(text: string): string {
  const cleaned = text
    .replace(/\s+/g, ' ')
    .replace(/^["'`]+|["'`]+$/g, '')
    .trim();
  if (!cleaned) return 'New Chat';
  const words = cleaned.split(' ').slice(0, 6).join(' ');
  return words.length > 48 ? `${words.slice(0, 45).trim()}…` : words;
}

const BRIEF_SECTION_KEY_ENUM = [
  'overview',
  'background_problem',
  'objectives',
  'target_audience',
  'scope',
  'functional_requirements',
  'non_functional_requirements',
  'features',
  'deliverables',
  'technical_requirements',
  'dependencies_constraints',
  'budget_timeline',
  'pending_information',
];

const PROPOSED_CHANGE_JSON_SCHEMA = {
  type: 'object',
  properties: {
    action: { type: 'string', enum: ['add', 'modify', 'clarify', 'exclude', 'status_change'] },
    targetReqCode: { type: 'string', nullable: true },
    summary: { type: 'string' },
    rationale: { type: 'string' },
    sourceNote: { type: 'string' },
    afterSnapshot: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        description: { type: 'string' },
        status: { type: 'string', enum: ['Confirmed', 'Unclear', 'Missing', 'Excluded'] },
        category: { type: 'string' },
        priority: { type: 'string', enum: ['High', 'Medium', 'Low'] },
        perspective: { type: 'string' },
        statusReason: { type: 'string' },
        sourcePhrase: { type: 'string', nullable: true },
        isAssumption: { type: 'boolean' },
      },
      required: ['title', 'description', 'status', 'category', 'priority', 'statusReason'],
    },
  },
  required: ['action', 'summary', 'rationale', 'sourceNote', 'afterSnapshot'],
};

const QUESTION_ITEM_JSON_SCHEMA = {
  type: 'object',
  properties: {
    code: { type: 'string' },
    question: { type: 'string' },
    whyItMatters: { type: 'string' },
    impactArea: {
      type: 'string',
      enum: ['Scope', 'Budget', 'Timeline', 'Features', 'Technical', 'Design', 'Marketing', 'Operations'],
    },
    priority: { type: 'string', enum: ['High', 'Medium', 'Low'] },
    relatedReqCodes: { type: 'array', items: { type: 'string' } },
  },
  required: ['code', 'question', 'whyItMatters', 'impactArea', 'priority', 'relatedReqCodes'],
};

const FULL_ANALYSIS_JSON_SCHEMA = {
  type: 'object',
  properties: {
    projectTitle: { type: 'string' },
    summary: { type: 'string' },
    understoodNarrative: { type: 'string' },
    projectComponents: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          whatItDoes: { type: 'string' },
          purpose: { type: 'string' },
          userInputNote: { type: 'string' },
        },
        required: ['name', 'whatItDoes', 'purpose', 'userInputNote'],
      },
    },
    field: { type: 'string' },
    projectNature: { type: 'string' },
    objectives: { type: 'array', items: { type: 'string' } },
    languageProfile: { type: 'string' },
    roles: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          roleName: { type: 'string' },
          domain: { type: 'string' },
          focusSummary: { type: 'string' },
          keyConcerns: { type: 'array', items: { type: 'string' } },
        },
        required: ['roleName', 'domain', 'focusSummary', 'keyConcerns'],
      },
    },
    crossContextInsights: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          connectedFields: { type: 'array', items: { type: 'string' } },
          explanation: { type: 'string' },
          impact: { type: 'string' },
          riskLevel: { type: 'string', enum: ['High', 'Medium', 'Low'] },
        },
        required: ['title', 'connectedFields', 'explanation', 'impact', 'riskLevel'],
      },
    },
    attentionItems: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          kind: {
            type: 'string',
            enum: ['Missing information', 'Contradiction', 'Unresolved decision', 'Critical dependency'],
          },
          title: { type: 'string' },
          explanation: { type: 'string' },
          severity: { type: 'string', enum: ['High', 'Medium', 'Low'] },
          relatedReqCodes: { type: 'array', items: { type: 'string' } },
        },
        required: ['kind', 'title', 'explanation', 'severity', 'relatedReqCodes'],
      },
    },
    duplicatesConsolidatedNote: { type: 'string' },
    requirements: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          code: { type: 'string' },
          title: { type: 'string' },
          description: { type: 'string' },
          category: { type: 'string' },
          perspective: { type: 'string' },
          status: { type: 'string', enum: ['Confirmed', 'Unclear', 'Missing', 'Excluded'] },
          priority: { type: 'string', enum: ['High', 'Medium', 'Low'] },
          statusReason: { type: 'string' },
          sourceTitle: { type: 'string', nullable: true },
          sourcePhrase: { type: 'string', nullable: true },
          isAssumption: { type: 'boolean' },
        },
        required: [
          'code',
          'title',
          'description',
          'category',
          'perspective',
          'status',
          'priority',
          'statusReason',
          'isAssumption',
        ],
      },
    },
    relationships: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          sourceReqCode: { type: 'string' },
          targetReqCode: { type: 'string' },
          type: {
            type: 'string',
            enum: ['depends_on', 'enables', 'impacts', 'conflicts_with', 'shares_data_with'],
          },
          label: { type: 'string' },
          explanation: { type: 'string' },
          changeImpact: { type: 'string' },
          isConflict: { type: 'boolean' },
          evidenceBasis: { type: 'string', enum: ['Source-backed', 'AI-proposed'] },
        },
        required: [
          'sourceReqCode',
          'targetReqCode',
          'type',
          'label',
          'explanation',
          'changeImpact',
          'isConflict',
          'evidenceBasis',
        ],
      },
    },
    questions: {
      type: 'array',
      items: QUESTION_ITEM_JSON_SCHEMA,
    },
  },
  required: [
    'projectTitle',
    'summary',
    'understoodNarrative',
    'projectComponents',
    'field',
    'projectNature',
    'objectives',
    'languageProfile',
    'roles',
    'crossContextInsights',
    'attentionItems',
    'duplicatesConsolidatedNote',
    'requirements',
    'relationships',
    'questions',
  ],
};

function findBestMatchingSource(
  sources: ProjectSource[],
  sourceTitle: string | null,
  sourcePhrase: string | null
): ProjectSource | null {
  if (sourcePhrase && sourcePhrase.trim().length > 2) {
    const lowerPhrase = sourcePhrase.trim().toLowerCase();
    const byPhrase = sources.find((s) => s.originalText.toLowerCase().includes(lowerPhrase));
    if (byPhrase) return byPhrase;
  }
  if (sourceTitle) {
    const lowerTitle = sourceTitle.trim().toLowerCase();
    const exact = sources.find((s) => s.title.toLowerCase() === lowerTitle);
    if (exact) return exact;
    const partial = sources.find((s) => s.title.toLowerCase().includes(lowerTitle));
    if (partial) return partial;
  }
  return sources[0] ?? null;
}

function buildProposedChangesFromOutput(
  project: ProjectState,
  rawChanges: Array<{
    action: ProposedChange['action'];
    targetReqCode?: string | null;
    summary: string;
    rationale: string;
    sourceNote: string;
    afterSnapshot: ProposedChange['afterSnapshot'];
  }>
): ProposedChange[] {
  const now = new Date().toISOString();
  return rawChanges.map((item) => {
    const targetReq = item.targetReqCode
      ? project.requirements.find(
          (r) => r.code.toUpperCase() === item.targetReqCode!.trim().toUpperCase()
        )
      : undefined;

    return {
      id: makeId('chg'),
      projectId: project.id,
      action: targetReq ? item.action : 'add',
      targetReqCode: targetReq ? targetReq.code : null,
      targetReqTitle: targetReq ? targetReq.title : null,
      summary: item.summary,
      rationale: item.rationale,
      sourceNote: item.sourceNote,
      beforeSnapshot: targetReq
        ? {
            title: targetReq.title,
            description: targetReq.description,
            status: targetReq.status,
            category: targetReq.category,
            priority: targetReq.priority,
            statusReason: targetReq.statusReason,
            sourcePhrase: targetReq.sourcePhrase,
          }
        : null,
      afterSnapshot: {
        title: item.afterSnapshot.title,
        description: item.afterSnapshot.description,
        status: item.afterSnapshot.status,
        category: item.afterSnapshot.category,
        priority: item.afterSnapshot.priority,
        perspective: item.afterSnapshot.perspective || targetReq?.perspective || 'Business Analyst',
        statusReason: item.afterSnapshot.statusReason,
        sourcePhrase: item.afterSnapshot.sourcePhrase ?? null,
        isAssumption: item.afterSnapshot.isAssumption ?? false,
      },
      status: 'Pending',
      createdAt: now,
    };
  });
}

async function runProjectAnalysis(project: ProjectState): Promise<ProjectState> {
  if (project.sources.length === 0) {
    throw new LlmServiceError(
      'Please share your project idea or attach a file before analysing.',
      400,
      'NO_SOURCES'
    );
  }

  const contextText = project.sources
    .map(
      (s, i) =>
        `[SOURCE ${i + 1}] Title: "${s.title}" | Type: ${s.type} | Clarification: ${s.isClarification ? 'Yes' : 'No'}\n${s.originalText}`
    )
    .join('\n\n====================\n\n');

  const blocks: ContentBlock[] = [
    {
      type: 'text',
      text: `Analyze this complete project conversation and attachments. Compile:
1. A warm, plain-language "understoodNarrative" (3–5 sentences explaining the goal, problem, audience, expected outcome, and main parts in natural words) plus concise summary, objectives, and field/areas.
2. "projectComponents": ONLY genuine components, modules, sections, or areas supported by the user's input (name, whatItDoes, purpose, userInputNote).
3. Adaptive professional perspectives (Business Analyst ALWAYS included).
4. Cross-context connections and duplicate consolidation note.
5. Attention Required items highlighting only genuinely important missing info, contradictions, unresolved decisions, and critical dependencies.
6. Natural-language requirements classified as Confirmed, Unclear, Missing, or Excluded with exact verbatim sourcePhrase whenever present.
7. Only genuine, evidence-supported relationships (no artificial clusters or overcrowded links).
8. Prioritised clarification questions (never repeat answered questions).

Remember: NEVER write technical codes (like REQ-001 or Q-01) inside user-visible titles, descriptions, explanations, summaries, narratives, or questions.\n\n${contextText}`,
    },
  ];

  const blobs = await getSourceBlobsForProject(project.id);
  for (const blob of blobs.slice(0, 3)) {
    if (blob.mimeType.startsWith('image/')) {
      blocks.push({
        type: 'image',
        mime_type: blob.mimeType,
        data: blob.dataBase64,
      });
    }
  }

  const raw = await generateStructuredJson({
    systemInstruction: FULL_ANALYSIS_SYSTEM_PROMPT,
    input: blocks,
    jsonSchema: FULL_ANALYSIS_JSON_SCHEMA,
    thinkingLevel: 'medium',
  });

  const parsed = FullAnalysisOutputSchema.parse(raw);
  const now = new Date().toISOString();

  const roles = parsed.roles.map((r) => ({
    ...r,
    alwaysIncluded: r.roleName.toLowerCase().includes('business analyst'),
  }));
  if (!roles.some((r) => r.alwaysIncluded)) {
    roles.unshift({
      roleName: 'Business Analyst',
      domain: 'Scope & Requirement Clarity',
      focusSummary: 'Owns overall scope clarity, objective alignment, source evidence, and conflict resolution.',
      keyConcerns: ['Complete scope', 'Unambiguous goals', 'Hidden gaps'],
      alwaysIncluded: true,
    });
  }

  const requirements: RequirementItem[] = parsed.requirements.map((r, index) => {
    const code = r.code.trim() || `REQ-${String(index + 1).padStart(3, '0')}`;
    const matchedSource =
      r.status === 'Missing'
        ? null
        : findBestMatchingSource(project.sources, r.sourceTitle, r.sourcePhrase);
    const safeStatus = r.isAssumption && r.status === 'Confirmed' ? 'Unclear' : r.status;
    return {
      id: makeId('req'),
      projectId: project.id,
      code,
      title: r.title,
      description: r.description,
      category: r.category,
      perspective: r.perspective,
      status: safeStatus,
      priority: r.priority,
      statusReason: r.statusReason,
      sourceId: matchedSource?.id ?? null,
      sourceTitle: matchedSource?.title ?? r.sourceTitle ?? null,
      sourcePhrase: r.status === 'Missing' ? null : r.sourcePhrase ?? null,
      isAssumption: r.isAssumption,
      approved: safeStatus === 'Confirmed',
      updatedAt: now,
    };
  });

  const validCodes = new Set(requirements.map((r) => r.code));
  const relationships: RequirementRelationship[] = parsed.relationships
    .filter(
      (rel) =>
        validCodes.has(rel.sourceReqCode) &&
        validCodes.has(rel.targetReqCode) &&
        rel.sourceReqCode !== rel.targetReqCode
    )
    .map((rel) => ({
      id: makeId('rel'),
      projectId: project.id,
      sourceReqCode: rel.sourceReqCode,
      targetReqCode: rel.targetReqCode,
      type: rel.type,
      label: rel.label,
      explanation: rel.explanation,
      changeImpact: rel.changeImpact,
      isConflict: rel.isConflict || rel.type === 'conflicts_with',
      evidenceBasis: rel.evidenceBasis,
    }));

  const attentionItems = parsed.attentionItems.map((item) => ({
    id: makeId('att'),
    kind: item.kind,
    title: item.title,
    explanation: item.explanation,
    severity: item.severity,
    relatedReqCodes: item.relatedReqCodes.filter((c) => validCodes.has(c)),
  }));

  const questions: ClarificationQuestion[] = parsed.questions.map((q, idx) => ({
    id: makeId('q'),
    projectId: project.id,
    code: q.code.trim() || `Q-${String(idx + 1).padStart(2, '0')}`,
    question: q.question,
    whyItMatters: q.whyItMatters,
    impactArea: q.impactArea,
    priority: q.priority,
    relatedReqCodes: q.relatedReqCodes.filter((code) => validCodes.has(code)),
    status: 'Open',
    answerText: null,
    createdAt: now,
  }));

  const confirmedCount = requirements.filter((r) => r.status === 'Confirmed').length;
  const unclearCount = requirements.filter((r) => r.status === 'Unclear').length;
  const missingCount = requirements.filter((r) => r.status === 'Missing').length;

  const finalTitle =
    project.meta.titleManuallyRenamed && project.meta.title !== 'New Chat'
      ? project.meta.title
      : parsed.projectTitle;

  const requestFollowUp: ChatMessage = {
    id: makeId('msg'),
    projectId: project.id,
    role: 'assistant',
    channel: 'request',
    content: `I've analysed everything you shared for **${finalTitle}** and organised ${requirements.length} requirements (${confirmedCount} confirmed, ${unclearCount} unclear, ${missingCount} missing). Click **Continue to Analysis** to review the overview, or keep chatting here to add or correct anything.`,
    activeTab: 'request',
    createdAt: now,
  };

  return {
    ...project,
    meta: {
      title: finalTitle,
      titleManuallyRenamed: project.meta.titleManuallyRenamed,
      summary: parsed.summary,
      understoodNarrative: parsed.understoodNarrative || parsed.summary,
      projectComponents: parsed.projectComponents.map((comp) => ({
        ...comp,
        id: makeId('comp'),
      })),
      field: parsed.field,
      projectNature: parsed.projectNature,
      objectives: parsed.objectives,
      languageProfile: parsed.languageProfile,
      roles,
      crossContextInsights: parsed.crossContextInsights.map((ins) => ({
        ...ins,
        id: makeId('ins'),
      })),
      attentionItems,
      duplicatesConsolidatedNote: parsed.duplicatesConsolidatedNote,
      lastAnalyzedAt: now,
    },
    requirements,
    relationships,
    questions,
    proposedChanges: [],
    requestMessages: [...(project.requestMessages || []), requestFollowUp],
  };
}

async function runBriefGeneration(project: ProjectState, customPrompt?: string): Promise<ProjectState> {
  if (project.requirements.length === 0) {
    throw new LlmServiceError('Please analyse your project before generating the Final Brief.', 400, 'NOT_ANALYZED');
  }

  const context = serializeProjectContext(project);
  const raw = await generateStructuredJson({
    systemInstruction: PROJECT_BRIEF_SYSTEM_PROMPT,
    input: `${customPrompt ? `USER INSTRUCTION:\n${customPrompt}\n\n` : ''}Compile a complete, professionally structured Final Brief and deliverables checklist from this verified project state. Include only relevant sections supported by context and clearly distinguish confirmed information from pending details. Never display technical codes.\n\n${context}`,
    jsonSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        sections: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              key: { type: 'string', enum: BRIEF_SECTION_KEY_ENUM },
              title: { type: 'string' },
              content: { type: 'string' },
              hasAssumptionsOrPending: { type: 'boolean' },
            },
            required: ['key', 'title', 'content', 'hasAssumptionsOrPending'],
          },
        },
        deliverablesChecklist: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              label: { type: 'string' },
              reqCode: { type: 'string', nullable: true },
              perspective: { type: 'string' },
            },
            required: ['label', 'perspective'],
          },
        },
      },
      required: ['title', 'sections', 'deliverablesChecklist'],
    },
    thinkingLevel: 'medium',
  });

  const parsed = ProjectBriefOutputSchema.parse(raw);
  const now = new Date().toISOString();
  const titleMap = new Map(project.requirements.map((r) => [r.code, r.title]));

  const sections: BriefSection[] = parsed.sections.map((sec) => ({
    id: makeId('sec'),
    key: sec.key as BriefSectionKey,
    title: sec.title,
    content: sec.content,
    hasAssumptionsOrPending: sec.hasAssumptionsOrPending,
    updatedAt: now,
  }));

  return {
    ...project,
    brief: {
      projectId: project.id,
      title: parsed.title,
      generatedAt: now,
      updatedAt: now,
      sections,
      deliverablesChecklist: parsed.deliverablesChecklist.map((item) => ({
        id: makeId('chk'),
        label: item.label,
        reqCode: item.reqCode ?? null,
        reqTitle: item.reqCode ? titleMap.get(item.reqCode) ?? null : null,
        checked: false,
        perspective: item.perspective,
      })),
    },
  };
}

// ---------------------------------------------------------------------------
// Dynamic AI Provider & API Credentials Settings (never returns raw keys)
// ---------------------------------------------------------------------------

apiRouter.get('/settings/ai', async (_req, res) => {
  try {
    const payload = await getAiSettingsPayload();
    res.json(payload);
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.put('/settings/ai', async (req, res) => {
  try {
    const body = (req.body || {}) as {
      providerId?: string;
      model?: string;
      baseUrl?: string;
      apiKey?: string;
      discoveredModels?: unknown;
      discoveryMeta?: {
        status: 'ok' | 'error';
        message: string;
        checkedAt: string;
        errorCode?: string;
      };
      testResult?: {
        status: 'ok' | 'error';
        errorCode?: string;
        modelStatus?: string;
        message: string;
        testedAt: string;
      };
    };
    const payload = await saveAiSettingsConfiguration({
      providerId: typeof body.providerId === 'string' ? body.providerId : '',
      model: typeof body.model === 'string' ? body.model : '',
      baseUrl: typeof body.baseUrl === 'string' ? body.baseUrl : '',
      apiKey: typeof body.apiKey === 'string' ? body.apiKey : '',
      discoveredModels: Array.isArray(body.discoveredModels)
        ? (body.discoveredModels as Parameters<typeof saveAiSettingsConfiguration>[0]['discoveredModels'])
        : undefined,
      discoveryMeta: body.discoveryMeta
        ? (body.discoveryMeta as Parameters<typeof saveAiSettingsConfiguration>[0]['discoveryMeta'])
        : undefined,
      testResult: body.testResult
        ? (body.testResult as Parameters<typeof saveAiSettingsConfiguration>[0]['testResult'])
        : undefined,
    });
    res.json(payload);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid AI configuration.' });
  }
});

apiRouter.post('/settings/ai/models/refresh', async (req, res) => {
  try {
    const body = (req.body || {}) as {
      providerId?: string;
      baseUrl?: string;
      apiKey?: string;
      selectedModel?: string;
      maxProbes?: number;
    };
    const providerId = typeof body.providerId === 'string' ? body.providerId : '';
    const creds = await resolveCredentialsForAction({
      providerId,
      apiKey: typeof body.apiKey === 'string' ? body.apiKey : undefined,
      baseUrl: typeof body.baseUrl === 'string' ? body.baseUrl : undefined,
    });

    const result = await discoverAndVerifyModels({
      providerId,
      apiKey: creds.apiKey,
      baseUrl: creds.baseUrl,
      selectedModel: typeof body.selectedModel === 'string' ? body.selectedModel : '',
      maxProbes: typeof body.maxProbes === 'number' ? body.maxProbes : 5,
    });

    if (creds.usingSavedCredentials) {
      await persistDiscoveryResult(result);
    }

    res.json(result);
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.post('/settings/ai/models/verify', async (req, res) => {
  try {
    const body = (req.body || {}) as {
      providerId?: string;
      modelId?: string;
      baseUrl?: string;
      apiKey?: string;
    };
    const providerId = typeof body.providerId === 'string' ? body.providerId : '';
    const modelId = typeof body.modelId === 'string' ? body.modelId.trim() : '';
    if (!modelId || modelId.length > 160) {
      res.status(400).json({ error: 'Please provide a valid model identifier to verify.' });
      return;
    }

    const creds = await resolveCredentialsForAction({
      providerId,
      apiKey: typeof body.apiKey === 'string' ? body.apiKey : undefined,
      baseUrl: typeof body.baseUrl === 'string' ? body.baseUrl : undefined,
    });
    const existingModel = creds.existingModels.find((m) => m.id === modelId);

    const result = await verifySingleModel({
      providerId,
      apiKey: creds.apiKey,
      baseUrl: creds.baseUrl,
      modelId,
      existingModel,
    });

    if (creds.usingSavedCredentials) {
      await persistVerifiedModel(result);
    }

    res.json(result);
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.post('/settings/ai/test', async (req, res) => {
  try {
    const body = (req.body || {}) as {
      providerId?: string;
      model?: string;
      baseUrl?: string;
      apiKey?: string;
    };
    const { result, usingSavedCredentials } = await testAiConnection({
      providerId: typeof body.providerId === 'string' ? body.providerId : '',
      model: typeof body.model === 'string' ? body.model : '',
      baseUrl: typeof body.baseUrl === 'string' ? body.baseUrl : '',
      apiKey: typeof body.apiKey === 'string' ? body.apiKey : '',
    });

    const active = await resolveActiveAiConfig();
    if (usingSavedCredentials && active.providerId === body.providerId) {
      await recordAiTestResult(result);
    }

    res.json(result);
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.delete('/settings/ai/key', async (_req, res) => {
  try {
    const payload = await removeSavedAiKey();
    res.json(payload);
  } catch (err) {
    sendError(res, err);
  }
});

// ---------------------------------------------------------------------------
// Conversations / Chat History CRUD
// ---------------------------------------------------------------------------

apiRouter.get('/projects', async (_req, res) => {
  try {
    const rows = await listProjects();
    res.json({ projects: rows });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.post('/projects', async (_req, res) => {
  try {
    const id = makeId('proj');
    const state = createEmptyProjectState(id);
    const saved = await saveProject(state);
    res.status(201).json({ project: saved });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.get('/projects/:id', async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    res.json({ project });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.patch('/projects/:id', async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const { title } = req.body as { title?: string };
    const trimmed = title?.trim();
    if (!trimmed) {
      res.status(400).json({ error: 'Please provide a valid title.' });
      return;
    }
    const saved = await saveProject({
      ...project,
      meta: {
        ...project.meta,
        title: trimmed.slice(0, 80),
        titleManuallyRenamed: true,
      },
    });
    res.json({ project: saved });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.delete('/projects/:id', async (req, res) => {
  try {
    const deleted = await deleteProject(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    sendError(res, err);
  }
});

// ---------------------------------------------------------------------------
// Request Tab Conversational Intake & Multimodal Uploads
// ---------------------------------------------------------------------------

apiRouter.post('/projects/:id/request/message', async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }

    const { text, sourceType, attachments } = req.body as {
      text?: string;
      sourceType?: 'text' | 'voice';
      attachments?: ChatAttachmentRef[];
    };

    const trimmed = typeof text === 'string' ? text.trim() : '';
    const attachedList = Array.isArray(attachments) ? attachments : [];
    if (!trimmed && attachedList.length === 0) {
      res.status(400).json({ error: 'Please enter a message or attach a file.' });
      return;
    }

    const now = new Date().toISOString();
    let updatedSources = [...project.sources];

    // Save typed/voice message text as a preserved source for exact evidence tracing
    if (trimmed) {
      const msgNumber = project.sources.filter((s) => !s.isClarification && (s.type === 'text' || s.type === 'voice')).length + 1;
      updatedSources.push({
        id: makeId('src'),
        projectId: project.id,
        type: sourceType === 'voice' ? 'voice' : 'text',
        title: sourceType === 'voice' ? `Voice note ${msgNumber}` : `Conversation message ${msgNumber}`,
        mimeType: 'text/plain',
        sizeBytes: Buffer.byteLength(trimmed, 'utf8'),
        originalText: trimmed,
        extractedSummary: trimmed.slice(0, 120),
        languageDetected: 'Auto',
        isClarification: false,
        createdAt: now,
      });
    }

    const userMsg: ChatMessage = {
      id: makeId('msg'),
      projectId: project.id,
      role: 'user',
      channel: 'request',
      content: trimmed || (attachedList.length > 0 ? `Shared ${attachedList.length} attachment${attachedList.length === 1 ? '' : 's'}.` : ''),
      activeTab: 'request',
      attachments: attachedList.length > 0 ? attachedList : undefined,
      createdAt: now,
    };

    // Auto-generate meaningful title from the initial discussion if not manually renamed
    const isInitialTurn =
      !project.meta.titleManuallyRenamed &&
      (project.meta.title === 'New Chat' || project.meta.title === 'Untitled Project');
    const nextTitle = isInitialTurn && trimmed ? deriveTitleFromMessage(trimmed) : project.meta.title;

    const historyText = [...(project.requestMessages || []), userMsg]
      .slice(-10)
      .map((m) => `${m.role === 'user' ? 'USER' : 'ASSISTANT'}: ${m.content}`)
      .join('\n\n');

    const attachedText = attachedList
      .map((a) => {
        const src = updatedSources.find((s) => s.id === a.sourceId);
        return src ? `Attachment "${src.title}" (${src.type}): ${src.originalText.slice(0, 1800)}` : `Attachment "${a.name}"`;
      })
      .join('\n\n');

    const activeCfg = await resolveActiveAiConfig();
    let replyText = '';
    if (!activeCfg.apiKey) {
      replyText =
        'Your project details were saved safely. To enable live AI replies and analysis, open **Settings → AI & API Configuration** and connect a provider.';
    } else {
      try {
        replyText = await generateText({
          systemInstruction: REQUEST_CONVERSATION_SYSTEM_PROMPT,
          input: `CONVERSATION SO FAR:\n${historyText}${attachedText ? `\n\nNEW ATTACHMENTS:\n${attachedText}` : ''}\n\nRespond naturally and concisely.`,
          thinkingLevel: 'minimal',
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'The AI provider could not respond right now.';
        replyText = `Your project details were saved safely, but the AI provider could not respond: ${msg}`;
      }
    }

    const assistantMsg: ChatMessage = {
      id: makeId('msg'),
      projectId: project.id,
      role: 'assistant',
      channel: 'request',
      content: replyText,
      activeTab: 'request',
      createdAt: new Date().toISOString(),
    };

    const saved = await saveProject({
      ...project,
      meta: { ...project.meta, title: nextTitle },
      sources: updatedSources,
      requestMessages: [...(project.requestMessages || []), userMsg, assistantMsg],
    });

    res.status(201).json({ project: saved });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.post('/projects/:id/sources', async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }

    const { text, title, type, isClarification, language } = req.body as {
      text?: string;
      title?: string;
      type?: 'text' | 'voice';
      isClarification?: boolean;
      language?: string;
    };

    const trimmed = typeof text === 'string' ? text.trim() : '';
    if (!trimmed) {
      res.status(400).json({ error: 'Please enter project details before adding.' });
      return;
    }

    const sourceType = type === 'voice' ? 'voice' : 'text';
    const newSource: ProjectSource = {
      id: makeId('src'),
      projectId: project.id,
      type: sourceType,
      title:
        title?.trim() ||
        (sourceType === 'voice'
          ? `Voice note ${project.sources.filter((s) => s.type === 'voice').length + 1}`
          : `Note ${project.sources.filter((s) => s.type === 'text').length + 1}`),
      mimeType: 'text/plain',
      sizeBytes: Buffer.byteLength(trimmed, 'utf8'),
      originalText: trimmed,
      extractedSummary: trimmed.slice(0, 140),
      languageDetected: language?.trim() || 'Auto',
      isClarification: Boolean(isClarification),
      createdAt: new Date().toISOString(),
    };

    const saved = await saveProject({
      ...project,
      sources: [...project.sources, newSource],
    });
    res.status(201).json({ project: saved, source: newSource });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.post('/projects/:id/sources/upload', upload.array('files', APP_CONFIG.maxFilesPerUpload), async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }

    const files = (req.files as Express.Multer.File[]) || [];
    if (files.length === 0) {
      res.status(400).json({ error: 'No files were uploaded.' });
      return;
    }

    const isClarification = req.body?.isClarification === 'true';
    const addedSources: ProjectSource[] = [];
    const errors: string[] = [];

    for (const file of files) {
      const check = validateUploadFile(file);
      if (!check.ok) {
        errors.push(check.error);
        continue;
      }
      try {
        const processed = await processUploadedFile(file, check.kind);
        const sourceId = makeId('src');
        if (processed.binaryBase64) {
          await saveSourceBlob(sourceId, project.id, processed.mimeType, processed.binaryBase64);
        }
        addedSources.push({
          id: sourceId,
          projectId: project.id,
          type: processed.type,
          title: processed.title,
          mimeType: processed.mimeType,
          sizeBytes: processed.sizeBytes,
          originalText: processed.originalText,
          extractedSummary: processed.extractedSummary,
          languageDetected: processed.languageDetected,
          isClarification,
          previewDataUrl: processed.previewDataUrl,
          createdAt: new Date().toISOString(),
        });
      } catch (e) {
        errors.push(e instanceof Error ? e.message : `Failed to process "${file.originalname}".`);
      }
    }

    if (addedSources.length === 0) {
      res.status(400).json({ error: errors.join(' ') || 'No valid files could be processed.' });
      return;
    }

    const updated = await saveProject({
      ...project,
      sources: [...project.sources, ...addedSources],
    });
    res.status(201).json({
      project: updated,
      addedSources,
      warnings: errors.length > 0 ? errors : undefined,
    });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.delete('/projects/:id/sources/:sourceId', async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    await deleteSourceBlob(req.params.sourceId);
    const updated = await saveProject({
      ...project,
      sources: project.sources.filter((s) => s.id !== req.params.sourceId),
      requestMessages: (project.requestMessages || []).map((m) =>
        m.attachments
          ? { ...m, attachments: m.attachments.filter((a) => a.sourceId !== req.params.sourceId) }
          : m
      ),
    });
    res.json({ project: updated });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.post('/projects/:id/transcribe', audioUpload.single('audio'), async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const file = req.file;
    if (!file || file.size === 0) {
      res.status(400).json({ error: 'No audio recording was received.' });
      return;
    }
    const transcript = await transcribeAudioBase64(
      file.buffer.toString('base64'),
      file.mimetype || 'audio/webm'
    );
    res.json({ transcript });
  } catch (err) {
    sendError(res, err);
  }
});

// ---------------------------------------------------------------------------
// Analysis, Requirements & Relationship Map
// ---------------------------------------------------------------------------

apiRouter.post('/projects/:id/analyze', async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const analyzed = await runProjectAnalysis(project);
    const saved = await saveProject(analyzed);
    res.json({ project: saved });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.patch('/projects/:id/requirements/:reqId', async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const idx = project.requirements.findIndex((r) => r.id === req.params.reqId);
    if (idx === -1) {
      res.status(404).json({ error: 'Requirement not found.' });
      return;
    }

    const patch = req.body as Partial<RequirementItem>;
    const current = project.requirements[idx];
    const allowedStatuses = new Set(['Confirmed', 'Unclear', 'Missing', 'Excluded']);
    const allowedPriorities = new Set(['High', 'Medium', 'Low']);

    const nextStatus =
      patch.status && allowedStatuses.has(patch.status) ? patch.status : current.status;
    const nextPriority =
      patch.priority && allowedPriorities.has(patch.priority) ? patch.priority : current.priority;

    const updatedReq: RequirementItem = {
      ...current,
      title: typeof patch.title === 'string' && patch.title.trim() ? patch.title.trim() : current.title,
      description:
        typeof patch.description === 'string' && patch.description.trim()
          ? patch.description.trim()
          : current.description,
      category:
        typeof patch.category === 'string' && patch.category.trim()
          ? patch.category.trim()
          : current.category,
      status: nextStatus,
      priority: nextPriority,
      statusReason:
        typeof patch.statusReason === 'string' && patch.statusReason.trim()
          ? patch.statusReason.trim()
          : current.statusReason,
      approved: typeof patch.approved === 'boolean' ? patch.approved : nextStatus === 'Confirmed',
      isAssumption: typeof patch.isAssumption === 'boolean' ? patch.isAssumption : current.isAssumption,
      updatedAt: new Date().toISOString(),
    };

    const nextRequirements = [...project.requirements];
    nextRequirements[idx] = updatedReq;

    const saved = await saveProject({ ...project, requirements: nextRequirements });
    res.json({ project: saved, requirement: updatedReq });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.post('/projects/:id/relationships/refresh', async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    if (project.requirements.length < 2) {
      res.json({ project });
      return;
    }

    const reqList = project.requirements
      .map((r) => `[key: ${r.code}] "${r.title}" (${r.status} · ${r.category}): ${r.description}`)
      .join('\n');

    const raw = await generateStructuredJson({
      systemInstruction: RELATIONSHIP_REFRESH_SYSTEM_PROMPT,
      input: `Requirements:\n${reqList}\n\nProject overview: ${project.meta.summary}`,
      jsonSchema: {
        type: 'object',
        properties: {
          relationships: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                sourceReqCode: { type: 'string' },
                targetReqCode: { type: 'string' },
                type: {
                  type: 'string',
                  enum: ['depends_on', 'enables', 'impacts', 'conflicts_with', 'shares_data_with'],
                },
                label: { type: 'string' },
                explanation: { type: 'string' },
                changeImpact: { type: 'string' },
                isConflict: { type: 'boolean' },
                evidenceBasis: { type: 'string', enum: ['Source-backed', 'AI-proposed'] },
              },
              required: [
                'sourceReqCode',
                'targetReqCode',
                'type',
                'label',
                'explanation',
                'changeImpact',
                'isConflict',
                'evidenceBasis',
              ],
            },
          },
        },
        required: ['relationships'],
      },
      thinkingLevel: 'low',
    });

    const parsed = RelationshipRefreshSchema.parse(raw);
    const validCodes = new Set(project.requirements.map((r) => r.code));
    const relationships: RequirementRelationship[] = parsed.relationships
      .filter(
        (rel) =>
          validCodes.has(rel.sourceReqCode) &&
          validCodes.has(rel.targetReqCode) &&
          rel.sourceReqCode !== rel.targetReqCode
      )
      .map((rel) => ({
        id: makeId('rel'),
        projectId: project.id,
        sourceReqCode: rel.sourceReqCode,
        targetReqCode: rel.targetReqCode,
        type: rel.type,
        label: rel.label,
        explanation: rel.explanation,
        changeImpact: rel.changeImpact,
        isConflict: rel.isConflict || rel.type === 'conflicts_with',
        evidenceBasis: rel.evidenceBasis,
      }));

    const saved = await saveProject({ ...project, relationships });
    res.json({ project: saved });
  } catch (err) {
    sendError(res, err);
  }
});

// ---------------------------------------------------------------------------
// Clarification Questions, Rewrite & Proposed Change Approval
// ---------------------------------------------------------------------------

apiRouter.post('/projects/:id/clarify/generate', async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const context = serializeProjectContext(project);
    const raw = await generateStructuredJson({
      systemInstruction: ADDITIONAL_QUESTIONS_SYSTEM_PROMPT,
      input: `Generate 3 to 4 new, non-duplicate clarification questions that have NOT yet been answered or asked.\n\n${context}`,
      jsonSchema: {
        type: 'object',
        properties: {
          questions: { type: 'array', items: QUESTION_ITEM_JSON_SCHEMA },
        },
        required: ['questions'],
      },
      thinkingLevel: 'low',
    });
    const parsed = AdditionalQuestionsSchema.parse(raw);
    const validCodes = new Set(project.requirements.map((r) => r.code));
    const added: ClarificationQuestion[] = [];
    for (const q of parsed.questions) {
      added.push({
        id: makeId('q'),
        projectId: project.id,
        code: nextQuestionCode([...project.questions, ...added]),
        question: q.question,
        whyItMatters: q.whyItMatters,
        impactArea: q.impactArea,
        priority: q.priority,
        relatedReqCodes: q.relatedReqCodes.filter((c) => validCodes.has(c)),
        status: 'Open',
        answerText: null,
        createdAt: new Date().toISOString(),
      });
    }
    const saved = await saveProject({ ...project, questions: [...project.questions, ...added] });
    res.json({ project: saved, addedCount: added.length });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.post('/projects/:id/clarify/questions/:qId/rewrite', async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const idx = project.questions.findIndex((q) => q.id === req.params.qId);
    if (idx === -1) {
      res.status(404).json({ error: 'Question not found.' });
      return;
    }
    const current = project.questions[idx];
    const raw = await generateStructuredJson({
      systemInstruction: REWRITE_QUESTION_SYSTEM_PROMPT,
      input: `Original question: "${current.question}"\nCurrent explanation: "${current.whyItMatters}"\nImpact area: ${current.impactArea}`,
      jsonSchema: {
        type: 'object',
        properties: {
          question: { type: 'string' },
          whyItMatters: { type: 'string' },
        },
        required: ['question', 'whyItMatters'],
      },
      thinkingLevel: 'minimal',
    });
    const parsed = RewriteQuestionSchema.parse(raw);
    const nextQs = [...project.questions];
    nextQs[idx] = { ...current, question: parsed.question, whyItMatters: parsed.whyItMatters };
    const saved = await saveProject({ ...project, questions: nextQs });
    res.json({ project: saved });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.post('/projects/:id/clarify/questions', async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const { question, whyItMatters, impactArea, priority } = req.body as Partial<ClarificationQuestion>;
    if (!question?.trim()) {
      res.status(400).json({ error: 'Question text is required.' });
      return;
    }
    const newQ: ClarificationQuestion = {
      id: makeId('q'),
      projectId: project.id,
      code: nextQuestionCode(project.questions),
      question: question.trim(),
      whyItMatters: whyItMatters?.trim() || 'Added to clarify project scope.',
      impactArea: impactArea || 'Scope',
      priority: priority || 'Medium',
      relatedReqCodes: [],
      status: 'Open',
      answerText: null,
      createdAt: new Date().toISOString(),
    };
    const saved = await saveProject({ ...project, questions: [...project.questions, newQ] });
    res.status(201).json({ project: saved, question: newQ });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.patch('/projects/:id/clarify/questions/:qId', async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const idx = project.questions.findIndex((q) => q.id === req.params.qId);
    if (idx === -1) {
      res.status(404).json({ error: 'Question not found.' });
      return;
    }
    const patch = req.body as Partial<ClarificationQuestion>;
    const current = project.questions[idx];
    const updatedQ: ClarificationQuestion = {
      ...current,
      question: typeof patch.question === 'string' && patch.question.trim() ? patch.question.trim() : current.question,
      status:
        patch.status && ['Open', 'Answered', 'Dismissed'].includes(patch.status)
          ? patch.status
          : current.status,
      priority:
        patch.priority && ['High', 'Medium', 'Low'].includes(patch.priority)
          ? patch.priority
          : current.priority,
      answerText: patch.answerText !== undefined ? patch.answerText : current.answerText,
    };
    const nextQs = [...project.questions];
    nextQs[idx] = updatedQ;
    const saved = await saveProject({ ...project, questions: nextQs });
    res.json({ project: saved, question: updatedQ });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.post('/projects/:id/clarify/respond', async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const { responseText, sourceType, targetQuestionCode } = req.body as {
      responseText?: string;
      sourceType?: 'text' | 'voice';
      targetQuestionCode?: string;
    };
    const trimmed = responseText?.trim() || '';
    if (!trimmed) {
      res.status(400).json({ error: 'Please provide an answer or clarification details.' });
      return;
    }

    const targetQ = targetQuestionCode
      ? project.questions.find((q) => q.code === targetQuestionCode)
      : undefined;

    const clarificationSource: ProjectSource = {
      id: makeId('src'),
      projectId: project.id,
      type: sourceType === 'voice' ? 'voice' : 'text',
      title: targetQ
        ? `Clarification: ${targetQ.question.slice(0, 44)}`
        : `Clarification update ${project.sources.filter((s) => s.isClarification).length + 1}`,
      mimeType: 'text/plain',
      sizeBytes: Buffer.byteLength(trimmed, 'utf8'),
      originalText: trimmed,
      extractedSummary: trimmed.slice(0, 120),
      languageDetected: 'Auto',
      isClarification: true,
      createdAt: new Date().toISOString(),
    };

    const projectWithSource: ProjectState = {
      ...project,
      sources: [...project.sources, clarificationSource],
    };

    const context = serializeProjectContext(projectWithSource);
    const raw = await generateStructuredJson({
      systemInstruction: CLARIFICATION_INTERPRET_SYSTEM_PROMPT,
      input: `EXISTING PROJECT CONTEXT:\n${context}\n\nNEW CLARIFICATION INPUT${targetQ ? ` (responding to: "${targetQ.question}")` : ''}:\n"${trimmed}"\n\nIdentify answered questions, propose specific reviewable requirement changes (do not silently overwrite), and add follow-up questions only if genuinely needed. Do not show technical codes in user-visible text.`,
      jsonSchema: {
        type: 'object',
        properties: {
          replySummary: { type: 'string' },
          answeredQuestionCodes: { type: 'array', items: { type: 'string' } },
          proposedChanges: { type: 'array', items: PROPOSED_CHANGE_JSON_SCHEMA },
          followUpQuestions: { type: 'array', items: QUESTION_ITEM_JSON_SCHEMA },
        },
        required: ['replySummary', 'answeredQuestionCodes', 'proposedChanges', 'followUpQuestions'],
      },
      thinkingLevel: 'low',
    });

    const parsed = ClarificationInterpretationSchema.parse(raw);
    const newChanges = buildProposedChangesFromOutput(projectWithSource, parsed.proposedChanges);

    const answeredSet = new Set(parsed.answeredQuestionCodes.map((c) => c.toUpperCase()));
    if (targetQuestionCode) answeredSet.add(targetQuestionCode.toUpperCase());

    const updatedQuestions = projectWithSource.questions.map((q) => {
      if (answeredSet.has(q.code.toUpperCase())) {
        return { ...q, status: 'Answered' as const, answerText: trimmed };
      }
      return q;
    });

    const addedFollowUps: ClarificationQuestion[] = [];
    for (const fq of parsed.followUpQuestions) {
      addedFollowUps.push({
        id: makeId('q'),
        projectId: project.id,
        code: nextQuestionCode([...updatedQuestions, ...addedFollowUps]),
        question: fq.question,
        whyItMatters: fq.whyItMatters,
        impactArea: fq.impactArea,
        priority: fq.priority,
        relatedReqCodes: fq.relatedReqCodes,
        status: 'Open',
        answerText: null,
        createdAt: new Date().toISOString(),
      });
    }

    const saved = await saveProject({
      ...projectWithSource,
      questions: [...updatedQuestions, ...addedFollowUps],
      proposedChanges: [...newChanges, ...projectWithSource.proposedChanges],
    });

    res.json({ project: saved, proposedChanges: newChanges, replySummary: parsed.replySummary });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.post('/projects/:id/changes/:changeId/resolve', async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const { decision } = req.body as { decision?: 'accept' | 'reject' };
    if (decision !== 'accept' && decision !== 'reject') {
      res.status(400).json({ error: 'Decision must be "accept" or "reject".' });
      return;
    }

    const changeIdx = project.proposedChanges.findIndex((c) => c.id === req.params.changeId);
    if (changeIdx === -1) {
      res.status(404).json({ error: 'Proposed change not found.' });
      return;
    }

    const change = project.proposedChanges[changeIdx];
    if (change.status !== 'Pending') {
      res.json({ project });
      return;
    }

    const now = new Date().toISOString();
    const nextRequirements = [...project.requirements];
    let updatedReqTitle: string | null = change.targetReqTitle ?? change.afterSnapshot.title;

    if (decision === 'accept') {
      if (change.targetReqCode) {
        const reqIdx = nextRequirements.findIndex((r) => r.code === change.targetReqCode);
        if (reqIdx !== -1) {
          const prev = nextRequirements[reqIdx];
          updatedReqTitle = change.afterSnapshot.title;
          nextRequirements[reqIdx] = {
            ...prev,
            title: change.afterSnapshot.title,
            description: change.afterSnapshot.description,
            category: change.afterSnapshot.category,
            priority: change.afterSnapshot.priority,
            status: change.afterSnapshot.status,
            perspective: change.afterSnapshot.perspective || prev.perspective,
            statusReason: change.afterSnapshot.statusReason,
            sourcePhrase:
              change.afterSnapshot.sourcePhrase !== undefined
                ? change.afterSnapshot.sourcePhrase
                : prev.sourcePhrase,
            isAssumption: change.afterSnapshot.isAssumption ?? false,
            approved: true,
            updatedAt: now,
          };
        }
      } else {
        const newCode = nextReqCode(nextRequirements);
        const latestClarification = [...project.sources].reverse().find((s) => s.isClarification);
        nextRequirements.push({
          id: makeId('req'),
          projectId: project.id,
          code: newCode,
          title: change.afterSnapshot.title,
          description: change.afterSnapshot.description,
          category: change.afterSnapshot.category,
          perspective: change.afterSnapshot.perspective || 'Business Analyst',
          status: change.afterSnapshot.status,
          priority: change.afterSnapshot.priority,
          statusReason: change.afterSnapshot.statusReason,
          sourceId: latestClarification?.id ?? null,
          sourceTitle: latestClarification?.title ?? change.sourceNote,
          sourcePhrase: change.afterSnapshot.sourcePhrase ?? null,
          isAssumption: change.afterSnapshot.isAssumption ?? false,
          approved: true,
          updatedAt: now,
        });
      }
    }

    const nextChanges = [...project.proposedChanges];
    nextChanges[changeIdx] = {
      ...change,
      status: decision === 'accept' ? 'Accepted' : 'Rejected',
    };

    const saved = await saveProject({
      ...project,
      requirements: nextRequirements,
      proposedChanges: nextChanges,
    });
    res.json({ project: saved, updatedReqTitle });
  } catch (err) {
    sendError(res, err);
  }
});

// ---------------------------------------------------------------------------
// Final Brief Generation, Single-Section Regeneration & Exports
// ---------------------------------------------------------------------------

apiRouter.post('/projects/:id/brief/generate', async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const { prompt } = (req.body || {}) as { prompt?: string };
    const updated = await runBriefGeneration(project, prompt);
    const saved = await saveProject(updated);
    res.json({ project: saved });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.patch('/projects/:id/brief/sections/:sectionKey', async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project || !project.brief) {
      res.status(404).json({ error: 'Final Brief not found.' });
      return;
    }
    const { content } = req.body as { content?: string };
    if (typeof content !== 'string') {
      res.status(400).json({ error: 'Content must be text.' });
      return;
    }
    const now = new Date().toISOString();
    const sections = project.brief.sections.map((sec) =>
      sec.key === req.params.sectionKey ? { ...sec, content, updatedAt: now } : sec
    );
    const saved = await saveProject({
      ...project,
      brief: { ...project.brief, sections, updatedAt: now },
    });
    res.json({ project: saved });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.post('/projects/:id/brief/sections/:sectionKey/regenerate', async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project || !project.brief) {
      res.status(404).json({ error: 'Final Brief not found.' });
      return;
    }
    const targetSec = project.brief.sections.find((s) => s.key === req.params.sectionKey);
    if (!targetSec) {
      res.status(404).json({ error: 'Brief section not found.' });
      return;
    }
    const { instruction } = (req.body || {}) as { instruction?: string };
    const context = serializeProjectContext(project);
    const raw = await generateStructuredJson({
      systemInstruction: SINGLE_SECTION_REGEN_SYSTEM_PROMPT,
      input: `PROJECT CONTEXT:\n${context}\n\nSECTION TO REGENERATE: "${targetSec.title}"\nCURRENT CONTENT:\n${targetSec.content}\n${instruction ? `\nUSER INSTRUCTION: ${instruction}` : ''}\n\nRegenerate only this section clearly and professionally without repeating unrelated sections.`,
      jsonSchema: {
        type: 'object',
        properties: {
          content: { type: 'string' },
          hasAssumptionsOrPending: { type: 'boolean' },
        },
        required: ['content', 'hasAssumptionsOrPending'],
      },
      thinkingLevel: 'low',
    });
    const parsed = SingleSectionRegenSchema.parse(raw);
    const now = new Date().toISOString();
    const sections = project.brief.sections.map((s) =>
      s.key === targetSec.key
        ? {
            ...s,
            content: parsed.content,
            hasAssumptionsOrPending: parsed.hasAssumptionsOrPending,
            updatedAt: now,
          }
        : s
    );
    const saved = await saveProject({
      ...project,
      brief: { ...project.brief, sections, updatedAt: now },
    });
    res.json({ project: saved });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.patch('/projects/:id/brief/checklist/:itemId', async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project || !project.brief) {
      res.status(404).json({ error: 'Final Brief not found.' });
      return;
    }
    const { checked } = req.body as { checked?: boolean };
    const checklist = project.brief.deliverablesChecklist.map((item) =>
      item.id === req.params.itemId ? { ...item, checked: Boolean(checked) } : item
    );
    const saved = await saveProject({
      ...project,
      brief: { ...project.brief, deliverablesChecklist: checklist, updatedAt: new Date().toISOString() },
    });
    res.json({ project: saved });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.get('/projects/:id/brief/export/:format', async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project || !project.brief) {
      res.status(404).json({ error: 'Generate the Final Brief before exporting.' });
      return;
    }
    const format = req.params.format.toLowerCase();
    if (format === 'docx') {
      const buffer = await generateBriefDocx(project);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      );
      res.setHeader('Content-Disposition', `attachment; filename="${getExportFilename(project, 'docx')}"`);
      res.send(buffer);
      return;
    }
    if (format === 'pdf') {
      const buffer = await generateBriefPdf(project);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${getExportFilename(project, 'pdf')}"`);
      res.send(buffer);
      return;
    }
    res.status(400).json({ error: 'Unsupported export format. Use "docx" or "pdf".' });
  } catch (err) {
    sendError(res, err);
  }
});

// ---------------------------------------------------------------------------
// On-Demand Project Assistant (Shared Context Across All Four Tabs)
// ---------------------------------------------------------------------------

apiRouter.post('/projects/:id/chat', async (req, res) => {
  try {
    const project = await getProject(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }

    const { message, activeTab } = req.body as {
      message?: string;
      activeTab?: TabId;
    };

    const userText = message?.trim() || '';
    if (!userText) {
      res.status(400).json({ error: 'Please type a message.' });
      return;
    }

    const currentTab: TabId =
      activeTab && ['request', 'analysis', 'evidence', 'clarify', 'graph', 'brief'].includes(activeTab)
        ? activeTab
        : 'request';

    const userMsg: ChatMessage = {
      id: makeId('msg'),
      projectId: project.id,
      role: 'user',
      channel: 'assistant',
      content: userText,
      activeTab: currentTab,
      createdAt: new Date().toISOString(),
    };

    const recentHistory = project.messages
      .slice(-12)
      .map((m) => `${m.role === 'user' ? 'USER' : 'ASSISTANT'} (${m.activeTab}): ${m.content}`)
      .join('\n\n');

    const context = serializeProjectContext(project);
    const raw = await generateStructuredJson({
      systemInstruction: buildChatbotSystemPrompt(currentTab),
      input: `PROJECT STATE:\n${context}\n\nRECENT ASSISTANT CONVERSATION:\n${recentHistory}\n\nCURRENT USER MESSAGE (on ${currentTab} tab):\n${userText}`,
      jsonSchema: {
        type: 'object',
        properties: {
          reply: { type: 'string' },
          language: { type: 'string' },
          referencedReqCodes: { type: 'array', items: { type: 'string' } },
          proposedChanges: { type: 'array', items: PROPOSED_CHANGE_JSON_SCHEMA },
          updatedQuestionEdits: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                operation: { type: 'string', enum: ['add', 'rewrite', 'remove'] },
                code: { type: 'string' },
                question: { type: 'string' },
                whyItMatters: { type: 'string' },
                impactArea: {
                  type: 'string',
                  enum: ['Scope', 'Budget', 'Timeline', 'Features', 'Technical', 'Design', 'Marketing', 'Operations'],
                },
                priority: { type: 'string', enum: ['High', 'Medium', 'Low'] },
                relatedReqCodes: { type: 'array', items: { type: 'string' } },
              },
              required: ['operation'],
            },
          },
          briefSectionEdits: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                key: { type: 'string', enum: BRIEF_SECTION_KEY_ENUM },
                content: { type: 'string' },
                hasAssumptionsOrPending: { type: 'boolean' },
              },
              required: ['key', 'content', 'hasAssumptionsOrPending'],
            },
          },
          triggerBriefGeneration: { type: 'boolean' },
          triggerReanalysis: { type: 'boolean' },
        },
        required: [
          'reply',
          'language',
          'referencedReqCodes',
          'proposedChanges',
          'updatedQuestionEdits',
          'briefSectionEdits',
          'triggerBriefGeneration',
          'triggerReanalysis',
        ],
      },
      thinkingLevel: 'low',
    });

    const parsed = ChatbotTurnSchema.parse(raw);
    const now = new Date().toISOString();

    let nextState: ProjectState = {
      ...project,
      messages: [...project.messages, userMsg],
    };

    if (parsed.updatedQuestionEdits.length > 0) {
      let qs = [...nextState.questions];
      for (const edit of parsed.updatedQuestionEdits) {
        if (edit.operation === 'remove' && edit.code) {
          qs = qs.filter((q) => q.code.toUpperCase() !== edit.code!.toUpperCase());
        } else if (edit.operation === 'rewrite' && edit.code && edit.question) {
          qs = qs.map((q) =>
            q.code.toUpperCase() === edit.code!.toUpperCase()
              ? {
                  ...q,
                  question: edit.question!,
                  whyItMatters: edit.whyItMatters || q.whyItMatters,
                  priority: edit.priority || q.priority,
                  impactArea: edit.impactArea || q.impactArea,
                }
              : q
          );
        } else if (edit.operation === 'add' && edit.question) {
          qs.push({
            id: makeId('q'),
            projectId: project.id,
            code: nextQuestionCode(qs),
            question: edit.question,
            whyItMatters: edit.whyItMatters || 'Added via Project Assistant.',
            impactArea: edit.impactArea || 'Scope',
            priority: edit.priority || 'Medium',
            relatedReqCodes: edit.relatedReqCodes || [],
            status: 'Open',
            answerText: null,
            createdAt: now,
          });
        }
      }
      nextState = { ...nextState, questions: qs };
    }

    if (parsed.briefSectionEdits.length > 0 && nextState.brief) {
      const updatedSections = nextState.brief.sections.map((sec) => {
        const edit = parsed.briefSectionEdits.find((e) => e.key === sec.key);
        if (!edit) return sec;
        return {
          ...sec,
          content: edit.content,
          hasAssumptionsOrPending: edit.hasAssumptionsOrPending,
          updatedAt: now,
        };
      });
      nextState = {
        ...nextState,
        brief: { ...nextState.brief, sections: updatedSections, updatedAt: now },
      };
    }

    const newProposedChanges = buildProposedChangesFromOutput(nextState, parsed.proposedChanges);
    if (newProposedChanges.length > 0) {
      nextState = {
        ...nextState,
        proposedChanges: [...newProposedChanges, ...nextState.proposedChanges],
      };
    }

    const assistantMsg: ChatMessage = {
      id: makeId('msg'),
      projectId: project.id,
      role: 'assistant',
      channel: 'assistant',
      content: parsed.reply,
      activeTab: currentTab,
      language: parsed.language,
      referencedReqCodes: parsed.referencedReqCodes,
      proposedChangeIds: newProposedChanges.map((c) => c.id),
      createdAt: now,
    };
    nextState = {
      ...nextState,
      messages: [...nextState.messages, assistantMsg],
    };

    let suggestedTab: TabId | undefined;
    if (parsed.triggerReanalysis && nextState.sources.length > 0) {
      nextState = await runProjectAnalysis(nextState);
      suggestedTab = 'analysis';
    } else if (parsed.triggerBriefGeneration && nextState.requirements.length > 0) {
      nextState = await runBriefGeneration(nextState, userText);
      suggestedTab = 'brief';
    } else if (parsed.briefSectionEdits.length > 0 && nextState.brief) {
      suggestedTab = 'brief';
    }

    const saved = await saveProject(nextState);
    res.json({
      project: saved,
      reply: assistantMsg.content,
      proposedChanges: newProposedChanges,
      suggestedTab,
    });
  } catch (err) {
    sendError(res, err);
  }
});

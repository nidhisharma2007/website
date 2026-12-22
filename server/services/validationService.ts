import { z } from 'zod';

export const RequirementStatusSchema = z.enum(['Confirmed', 'Unclear', 'Missing', 'Excluded']);
export const PrioritySchema = z.enum(['High', 'Medium', 'Low']);
export const ImpactAreaSchema = z.enum([
  'Scope',
  'Budget',
  'Timeline',
  'Features',
  'Technical',
  'Design',
  'Marketing',
  'Operations',
]);
export const RelationshipTypeSchema = z.enum([
  'depends_on',
  'enables',
  'impacts',
  'conflicts_with',
  'shares_data_with',
]);

export const BriefSectionKeySchema = z.enum([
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
]);

export const RolePerspectiveSchema = z.object({
  roleName: z.string().min(1),
  domain: z.string().min(1),
  focusSummary: z.string().min(1),
  keyConcerns: z.array(z.string()).default([]),
});

export const CrossContextInsightSchema = z.object({
  title: z.string().min(1),
  connectedFields: z.array(z.string()).min(1),
  explanation: z.string().min(1),
  impact: z.string().min(1),
  riskLevel: PrioritySchema.default('Medium'),
});

export const AttentionItemSchema = z.object({
  kind: z
    .enum(['Missing information', 'Contradiction', 'Unresolved decision', 'Critical dependency'])
    .default('Missing information'),
  title: z.string().min(1),
  explanation: z.string().min(1),
  severity: PrioritySchema.default('Medium'),
  relatedReqCodes: z.array(z.string()).default([]),
});

export const AnalyzedRequirementSchema = z.object({
  code: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  category: z.string().min(1),
  perspective: z.string().min(1),
  status: RequirementStatusSchema,
  priority: PrioritySchema.default('Medium'),
  statusReason: z.string().min(1),
  sourceTitle: z.string().nullable().default(null),
  sourcePhrase: z.string().nullable().default(null),
  isAssumption: z.boolean().default(false),
});

export const AnalyzedRelationshipSchema = z.object({
  sourceReqCode: z.string().min(1),
  targetReqCode: z.string().min(1),
  type: RelationshipTypeSchema,
  label: z.string().min(1),
  explanation: z.string().min(1),
  changeImpact: z.string().min(1),
  isConflict: z.boolean().default(false),
  evidenceBasis: z.enum(['Source-backed', 'AI-proposed']).default('AI-proposed'),
});

export const AnalyzedQuestionSchema = z.object({
  code: z.string().min(1),
  question: z.string().min(1),
  whyItMatters: z.string().min(1),
  impactArea: ImpactAreaSchema.default('Scope'),
  priority: PrioritySchema.default('Medium'),
  relatedReqCodes: z.array(z.string()).default([]),
});

export const ProjectComponentSchema = z.object({
  name: z.string().min(1),
  whatItDoes: z.string().min(1),
  purpose: z.string().min(1),
  userInputNote: z.string().default(''),
});

export const FullAnalysisOutputSchema = z.object({
  projectTitle: z.string().min(1),
  summary: z.string().min(1),
  understoodNarrative: z.string().default(''),
  projectComponents: z.array(ProjectComponentSchema).default([]),
  field: z.string().min(1),
  projectNature: z.string().min(1),
  objectives: z.array(z.string()).default([]),
  languageProfile: z.string().default('English'),
  roles: z.array(RolePerspectiveSchema).min(1),
  crossContextInsights: z.array(CrossContextInsightSchema).default([]),
  attentionItems: z.array(AttentionItemSchema).default([]),
  duplicatesConsolidatedNote: z.string().default(''),
  requirements: z.array(AnalyzedRequirementSchema).min(1),
  relationships: z.array(AnalyzedRelationshipSchema).default([]),
  questions: z.array(AnalyzedQuestionSchema).default([]),
});

export const ProposedChangeOutputSchema = z.object({
  action: z.enum(['add', 'modify', 'clarify', 'exclude', 'status_change']),
  targetReqCode: z.string().nullable().default(null),
  summary: z.string().min(1),
  rationale: z.string().min(1),
  sourceNote: z.string().default('Follow-up clarification'),
  afterSnapshot: z.object({
    title: z.string().min(1),
    description: z.string().min(1),
    status: RequirementStatusSchema,
    category: z.string().min(1),
    priority: PrioritySchema.default('Medium'),
    perspective: z.string().optional(),
    statusReason: z.string().min(1),
    sourcePhrase: z.string().nullable().optional(),
    isAssumption: z.boolean().optional(),
  }),
});

export const ClarificationInterpretationSchema = z.object({
  replySummary: z.string().min(1),
  answeredQuestionCodes: z.array(z.string()).default([]),
  proposedChanges: z.array(ProposedChangeOutputSchema).default([]),
  followUpQuestions: z.array(AnalyzedQuestionSchema).default([]),
});

export const AdditionalQuestionsSchema = z.object({
  questions: z.array(AnalyzedQuestionSchema).min(1),
});

export const RewriteQuestionSchema = z.object({
  question: z.string().min(1),
  whyItMatters: z.string().min(1),
});

export const ChatbotTurnSchema = z.object({
  reply: z.string().min(1),
  language: z.string().default('English'),
  referencedReqCodes: z.array(z.string()).default([]),
  proposedChanges: z.array(ProposedChangeOutputSchema).default([]),
  updatedQuestionEdits: z
    .array(
      z.object({
        operation: z.enum(['add', 'rewrite', 'remove']),
        code: z.string().optional(),
        question: z.string().optional(),
        whyItMatters: z.string().optional(),
        impactArea: ImpactAreaSchema.optional(),
        priority: PrioritySchema.optional(),
        relatedReqCodes: z.array(z.string()).optional(),
      })
    )
    .default([]),
  briefSectionEdits: z
    .array(
      z.object({
        key: BriefSectionKeySchema,
        content: z.string().min(1),
        hasAssumptionsOrPending: z.boolean().default(false),
      })
    )
    .default([]),
  triggerBriefGeneration: z.boolean().default(false),
  triggerReanalysis: z.boolean().default(false),
});

export const ProjectBriefOutputSchema = z.object({
  title: z.string().min(1),
  sections: z
    .array(
      z.object({
        key: BriefSectionKeySchema,
        title: z.string().min(1),
        content: z.string().min(1),
        hasAssumptionsOrPending: z.boolean().default(false),
      })
    )
    .min(1),
  deliverablesChecklist: z
    .array(
      z.object({
        label: z.string().min(1),
        reqCode: z.string().nullable().default(null),
        perspective: z.string().default('Business Analyst'),
      })
    )
    .default([]),
});

export const SingleSectionRegenSchema = z.object({
  content: z.string().min(1),
  hasAssumptionsOrPending: z.boolean().default(false),
});

export const RelationshipRefreshSchema = z.object({
  relationships: z.array(AnalyzedRelationshipSchema).default([]),
});

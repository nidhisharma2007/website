import type {
  AiProviderDefinition,
  AiSettingsStatus,
  ChatAttachmentRef,
  ClarificationQuestion,
  ConnectionErrorCode,
  ConnectionTestResult,
  DiscoveredModel,
  ModelAvailabilityStatus,
  ModelDiscoveryResult,
  ModelVerifyResult,
  ProjectSource,
  ProjectState,
  ProjectSummaryRow,
  ProposedChange,
  RequirementItem,
  TabId,
} from '../../shared/types';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = (data as { error?: string })?.error || `Request failed (${response.status}).`;
    throw new Error(message);
  }
  return data as T;
}

export const api = {
  listProjects(): Promise<{ projects: ProjectSummaryRow[] }> {
    return requestJson('/api/projects');
  },

  createProject(): Promise<{ project: ProjectState }> {
    return requestJson('/api/projects', { method: 'POST' });
  },

  getProject(id: string): Promise<{ project: ProjectState }> {
    return requestJson(`/api/projects/${encodeURIComponent(id)}`);
  },

  renameProject(id: string, title: string): Promise<{ project: ProjectState }> {
    return requestJson(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title }),
    });
  },

  deleteProject(id: string): Promise<{ ok: boolean }> {
    return requestJson(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  sendRequestMessage(
    projectId: string,
    payload: {
      text: string;
      sourceType?: 'text' | 'voice';
      attachments?: ChatAttachmentRef[];
    }
  ): Promise<{ project: ProjectState }> {
    return requestJson(`/api/projects/${encodeURIComponent(projectId)}/request/message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  addTextSource(
    projectId: string,
    payload: {
      text: string;
      title?: string;
      type?: 'text' | 'voice';
      isClarification?: boolean;
      language?: string;
    }
  ): Promise<{ project: ProjectState; source: ProjectSource }> {
    return requestJson(`/api/projects/${encodeURIComponent(projectId)}/sources`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  async uploadFiles(
    projectId: string,
    files: File[],
    isClarification = false
  ): Promise<{ project: ProjectState; addedSources: ProjectSource[]; warnings?: string[] }> {
    const formData = new FormData();
    formData.append('isClarification', String(isClarification));
    files.forEach((file) => formData.append('files', file));
    return requestJson(`/api/projects/${encodeURIComponent(projectId)}/sources/upload`, {
      method: 'POST',
      body: formData,
    });
  },

  deleteSource(projectId: string, sourceId: string): Promise<{ project: ProjectState }> {
    return requestJson(
      `/api/projects/${encodeURIComponent(projectId)}/sources/${encodeURIComponent(sourceId)}`,
      { method: 'DELETE' }
    );
  },

  async transcribeAudio(projectId: string, audioBlob: Blob): Promise<{ transcript: string }> {
    const formData = new FormData();
    const ext = audioBlob.type.includes('mp4') ? 'm4a' : audioBlob.type.includes('ogg') ? 'ogg' : 'webm';
    formData.append('audio', audioBlob, `recording.${ext}`);
    return requestJson(`/api/projects/${encodeURIComponent(projectId)}/transcribe`, {
      method: 'POST',
      body: formData,
    });
  },

  analyzeProject(projectId: string): Promise<{ project: ProjectState }> {
    return requestJson(`/api/projects/${encodeURIComponent(projectId)}/analyze`, {
      method: 'POST',
    });
  },

  updateRequirement(
    projectId: string,
    reqId: string,
    patch: Partial<RequirementItem>
  ): Promise<{ project: ProjectState; requirement: RequirementItem }> {
    return requestJson(
      `/api/projects/${encodeURIComponent(projectId)}/requirements/${encodeURIComponent(reqId)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      }
    );
  },

  refreshRelationships(projectId: string): Promise<{ project: ProjectState }> {
    return requestJson(`/api/projects/${encodeURIComponent(projectId)}/relationships/refresh`, {
      method: 'POST',
    });
  },

  generateMoreQuestions(projectId: string): Promise<{ project: ProjectState; addedCount: number }> {
    return requestJson(`/api/projects/${encodeURIComponent(projectId)}/clarify/generate`, {
      method: 'POST',
    });
  },

  rewriteQuestion(projectId: string, questionId: string): Promise<{ project: ProjectState }> {
    return requestJson(
      `/api/projects/${encodeURIComponent(projectId)}/clarify/questions/${encodeURIComponent(questionId)}/rewrite`,
      { method: 'POST' }
    );
  },

  addQuestion(
    projectId: string,
    payload: Partial<ClarificationQuestion>
  ): Promise<{ project: ProjectState; question: ClarificationQuestion }> {
    return requestJson(`/api/projects/${encodeURIComponent(projectId)}/clarify/questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  updateQuestion(
    projectId: string,
    questionId: string,
    patch: Partial<ClarificationQuestion>
  ): Promise<{ project: ProjectState; question: ClarificationQuestion }> {
    return requestJson(
      `/api/projects/${encodeURIComponent(projectId)}/clarify/questions/${encodeURIComponent(questionId)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      }
    );
  },

  respondClarification(
    projectId: string,
    payload: {
      responseText: string;
      sourceType?: 'text' | 'voice';
      targetQuestionCode?: string;
    }
  ): Promise<{
    project: ProjectState;
    proposedChanges: ProposedChange[];
    replySummary: string;
  }> {
    return requestJson(`/api/projects/${encodeURIComponent(projectId)}/clarify/respond`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  resolveProposedChange(
    projectId: string,
    changeId: string,
    decision: 'accept' | 'reject'
  ): Promise<{ project: ProjectState; updatedReqTitle: string | null }> {
    return requestJson(
      `/api/projects/${encodeURIComponent(projectId)}/changes/${encodeURIComponent(changeId)}/resolve`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision }),
      }
    );
  },

  generateBrief(projectId: string, prompt?: string): Promise<{ project: ProjectState }> {
    return requestJson(`/api/projects/${encodeURIComponent(projectId)}/brief/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt }),
    });
  },

  updateBriefSection(
    projectId: string,
    sectionKey: string,
    content: string
  ): Promise<{ project: ProjectState }> {
    return requestJson(
      `/api/projects/${encodeURIComponent(projectId)}/brief/sections/${encodeURIComponent(sectionKey)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      }
    );
  },

  regenerateBriefSection(
    projectId: string,
    sectionKey: string,
    instruction?: string
  ): Promise<{ project: ProjectState }> {
    return requestJson(
      `/api/projects/${encodeURIComponent(projectId)}/brief/sections/${encodeURIComponent(sectionKey)}/regenerate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instruction }),
      }
    );
  },

  toggleChecklistItem(
    projectId: string,
    itemId: string,
    checked: boolean
  ): Promise<{ project: ProjectState }> {
    return requestJson(
      `/api/projects/${encodeURIComponent(projectId)}/brief/checklist/${encodeURIComponent(itemId)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ checked }),
      }
    );
  },

  sendChatMessage(
    projectId: string,
    message: string,
    activeTab: TabId
  ): Promise<{
    project: ProjectState;
    reply: string;
    proposedChanges: ProposedChange[];
    suggestedTab?: TabId;
  }> {
    return requestJson(`/api/projects/${encodeURIComponent(projectId)}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, activeTab }),
    });
  },

  getExportUrl(projectId: string, format: 'docx' | 'pdf'): string {
    return `/api/projects/${encodeURIComponent(projectId)}/brief/export/${format}`;
  },

  getAiSettings(): Promise<{
    providers: AiProviderDefinition[];
    status: AiSettingsStatus;
  }> {
    return requestJson('/api/settings/ai');
  },

  saveAiSettings(payload: {
    providerId: string;
    model: string;
    baseUrl?: string;
    apiKey?: string;
    discoveredModels?: DiscoveredModel[];
    discoveryMeta?: {
      status: 'ok' | 'error';
      message: string;
      checkedAt: string;
      errorCode?: ConnectionErrorCode;
    };
    testResult?: {
      status: 'ok' | 'error';
      errorCode?: ConnectionErrorCode;
      modelStatus?: ModelAvailabilityStatus;
      message: string;
      testedAt: string;
    };
  }): Promise<{
    providers: AiProviderDefinition[];
    status: AiSettingsStatus;
  }> {
    return requestJson('/api/settings/ai', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  refreshAiModels(payload: {
    providerId: string;
    baseUrl?: string;
    apiKey?: string;
    selectedModel?: string;
    maxProbes?: number;
  }): Promise<ModelDiscoveryResult> {
    return requestJson('/api/settings/ai/models/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  verifyAiModel(payload: {
    providerId: string;
    modelId: string;
    baseUrl?: string;
    apiKey?: string;
  }): Promise<ModelVerifyResult> {
    return requestJson('/api/settings/ai/models/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  testAiConnection(payload: {
    providerId: string;
    model: string;
    baseUrl?: string;
    apiKey?: string;
  }): Promise<ConnectionTestResult> {
    return requestJson('/api/settings/ai/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  removeAiKey(): Promise<{
    providers: AiProviderDefinition[];
    status: AiSettingsStatus;
  }> {
    return requestJson('/api/settings/ai/key', { method: 'DELETE' });
  },
};

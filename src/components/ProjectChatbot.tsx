import React, { useEffect, useRef, useState } from 'react';
import {
  Send,
  Mic,
  Square,
  Paperclip,
  Loader2,
  ChevronsRight,
  ArrowRight,
  Check,
  XCircle,
  Volume2,
  VolumeX,
  Calendar,
  Scale,
  Clock,
  ShieldCheck,
  BookOpen,
  Lightbulb,
  Upload,
  UserCheck,
  RefreshCw,
} from 'lucide-react';
import type { ProjectState, TabId } from '../../shared/types';
import { api } from '../lib/api';
import { useVoiceRecorder } from '../hooks/useVoiceRecorder';
import { MarkdownLite } from './MarkdownLite';

interface ProjectChatbotProps {
  project: ProjectState;
  activeTab: TabId;
  prefillMessage: string | null;
  onClearPrefill: () => void;
  onClose: () => void;
  onOpenGuide: () => void;
  onProjectUpdate: (project: ProjectState) => void;
  onNavigateTab: (tab: TabId) => void;
  onFocusRequirement: (reqCode: string) => void;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

const TAB_LABELS: Record<string, string> = {
  request: 'Request',
  analysis: 'Analysis',
  evidence: 'Evidence',
  clarify: 'Clarify',
  graph: 'Graph',
  brief: 'Brief',
  review: 'Analysis',
};

const QUICK_ACTION_CARDS: Record<
  TabId,
  Array<{ label: string; prompt: string; icon: React.ComponentType<{ className?: string }> }>
> = {
  request: [
    {
      label: 'What should I include in my project?',
      prompt: 'What key details should I include in my project description?',
      icon: Calendar,
    },
    {
      label: 'Suggest more details to add',
      prompt: 'Suggest useful details or constraints I might be missing so far.',
      icon: Scale,
    },
    {
      label: 'Explain the next steps',
      prompt: 'Explain what happens next after I click Analyse Project.',
      icon: Clock,
    },
    {
      label: 'Help me improve this description',
      prompt: 'Review what I have shared so far and suggest how to make it clearer.',
      icon: ShieldCheck,
    },
  ],
  analysis: [
    {
      label: 'Summarize in plain language',
      prompt: 'Explain what BriefReady understood in plain, simple language.',
      icon: Calendar,
    },
    {
      label: 'Which perspectives matter most?',
      prompt: 'Which professional perspectives matter most for this project and why?',
      icon: Scale,
    },
    {
      label: 'Spot missing decisions',
      prompt: 'What are the most important gaps or missing decisions right now?',
      icon: Clock,
    },
    {
      label: 'Check project risks',
      prompt: 'Are there any early risks or assumptions I should double check?',
      icon: ShieldCheck,
    },
  ],
  evidence: [
    {
      label: 'Why is an item unclear?',
      prompt: 'Why is an item marked unclear instead of confirmed?',
      icon: Calendar,
    },
    {
      label: 'List items without evidence',
      prompt: 'Which requirements still have no supporting statement from my input?',
      icon: Scale,
    },
    {
      label: 'Explain verification rules',
      prompt: 'How does BriefReady decide if a requirement is confirmed?',
      icon: Clock,
    },
    {
      label: 'Suggest what to confirm next',
      prompt: 'Which requirement should I verify first and why?',
      icon: ShieldCheck,
    },
  ],
  clarify: [
    {
      label: 'Generate more questions',
      prompt: 'Generate more helpful clarification questions for my project.',
      icon: Calendar,
    },
    {
      label: 'Simplify open questions',
      prompt: 'Rewrite the most important open questions more simply so I can send them.',
      icon: Scale,
    },
    {
      label: 'Prioritize questions',
      prompt: 'Which open question has the biggest impact on scope, cost, or timeline?',
      icon: Clock,
    },
    {
      label: 'Check for conflicts',
      prompt: 'Are there any contradictions or conflicts I need to decide?',
      icon: ShieldCheck,
    },
  ],
  graph: [
    {
      label: 'Explain key dependency',
      prompt: 'Explain the most important dependency between requirements.',
      icon: Calendar,
    },
    {
      label: 'Find potential conflicts',
      prompt: 'Are any two requirements in conflict or competing with each other?',
      icon: Scale,
    },
    {
      label: 'What breaks if scope shifts?',
      prompt: 'Which requirements would be affected most if the main deliverable changes?',
      icon: Clock,
    },
    {
      label: 'Summarize relationships',
      prompt: 'Give me a short plain-language summary of how the main parts connect.',
      icon: ShieldCheck,
    },
  ],
  brief: [
    {
      label: 'Improve project objectives',
      prompt: 'Suggest clearer, sharper wording for the project objectives section.',
      icon: Calendar,
    },
    {
      label: 'Check for pending items',
      prompt: 'List everything in the brief that still needs confirmation before sign-off.',
      icon: Scale,
    },
    {
      label: 'Tighten scope boundaries',
      prompt: 'Help me make the scope and exclusions crisp and unambiguous.',
      icon: Clock,
    },
    {
      label: 'Make ready to share',
      prompt: 'Review the brief for tone and clarity so it is ready to share with stakeholders.',
      icon: ShieldCheck,
    },
  ],
};

const TIPS = [
  {
    title: 'Add as much detail as you can',
    body: 'More context = better brief',
    icon: Lightbulb,
  },
  {
    title: 'Upload references & examples',
    body: 'Screenshots, docs, sketches help a lot',
    icon: Upload,
  },
  {
    title: 'Share constraints clearly',
    body: 'Budget, timeline, must-haves',
    icon: UserCheck,
  },
  {
    title: 'You can update anytime',
    body: "We'll keep everything in sync",
    icon: RefreshCw,
  },
];

export function ProjectChatbot({
  project,
  activeTab,
  prefillMessage,
  onClearPrefill,
  onClose,
  onOpenGuide,
  onProjectUpdate,
  onNavigateTab,
  onFocusRequirement,
  onError,
  onNotice,
}: ProjectChatbotProps) {
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const voice = useVoiceRecorder({
    projectId: project.id,
    onTranscript: (text) => {
      setInput((prev) => (prev ? `${prev} ${text}` : text));
    },
    onError,
  });

  useEffect(() => {
    if (prefillMessage) {
      setInput(prefillMessage);
      onClearPrefill();
    }
  }, [onClearPrefill, prefillMessage]);

  useEffect(() => {
    if (project.messages.some((m) => m.role === 'user')) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [project.messages.length, isSending]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  function toggleSpeak(msgId: string, text: string) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      onError('Spoken playback is not supported in this browser.');
      return;
    }
    if (speakingMsgId === msgId) {
      window.speechSynthesis.cancel();
      setSpeakingMsgId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const cleanText = text.replace(/\*\*|`/g, '');
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.onend = () => setSpeakingMsgId(null);
    utterance.onerror = () => setSpeakingMsgId(null);
    setSpeakingMsgId(msgId);
    window.speechSynthesis.speak(utterance);
  }

  async function handleSend(textOverride?: string) {
    const text = (textOverride ?? input).trim();
    if (!text || isSending) return;
    if (!textOverride) setInput('');
    setIsSending(true);
    try {
      const res = await api.sendChatMessage(project.id, text, activeTab);
      onProjectUpdate(res.project);
      if (res.proposedChanges.length > 0) {
        onNotice(
          `${res.proposedChanges.length} proposed change${res.proposedChanges.length === 1 ? '' : 's'} ready for your review.`
        );
      }
      if (res.suggestedTab && res.suggestedTab !== activeTab) {
        onNavigateTab(res.suggestedTab);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Assistant request failed.');
    } finally {
      setIsSending(false);
    }
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;
    setIsUploading(true);
    try {
      const res = await api.uploadFiles(project.id, files, activeTab === 'clarify');
      onProjectUpdate(res.project);
      if (res.warnings?.length) {
        onError(res.warnings.join(' '));
      } else {
        onNotice(
          `Attached ${res.addedSources.map((s) => s.title).join(', ')} to this project.`
        );
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to upload attachment.');
    } finally {
      setIsUploading(false);
    }
  }

  async function handleResolveChange(changeId: string, decision: 'accept' | 'reject') {
    setResolvingId(changeId);
    try {
      const res = await api.resolveProposedChange(project.id, changeId, decision);
      onProjectUpdate(res.project);
      onNotice(
        decision === 'accept' ? 'Change applied to requirements.' : 'Proposed change rejected.'
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not update proposed change.');
    } finally {
      setResolvingId(null);
    }
  }

  const reqTitleMap = new Map(project.requirements.map((r) => [r.code, r.title]));
  const hasConversation = project.messages.some((m) => m.role === 'user');

  const panelContent = (
    <div className="flex flex-col h-full bg-white text-[#0F172A]">
      {/* Header matching screenshot */}
      <div className="px-5 pt-5 pb-3 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-[16.5px] font-bold text-[#0F172A] tracking-tight truncate">
            Project Assistant
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-lg transition-colors shrink-0"
          aria-label="Collapse Project Assistant"
          title="Collapse Project Assistant"
        >
          <ChevronsRight className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto panel-scroll px-5 pb-4 space-y-5">
        <div className="space-y-4">
          <p className="text-[13.5px] text-[#334155] leading-relaxed">
            Hi! I&apos;m your project assistant.
            <br />
            How can I help you today?
          </p>

          {/* 4 Bordered Quick-Action Cards matching screenshot */}
          <div className="space-y-2">
            {QUICK_ACTION_CARDS[activeTab].map((card) => {
              const Icon = card.icon;
              return (
                <button
                  key={card.label}
                  type="button"
                  disabled={isSending}
                  onClick={() => void handleSend(card.prompt)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6EAF0] bg-white hover:border-[#CBD5E1] hover:bg-[#FAFBFD] text-left flex items-center gap-3 transition-colors disabled:opacity-50"
                >
                  <Icon className="w-4 h-4 text-[#475569] shrink-0" />
                  <span className="text-[13px] font-medium text-[#1E293B] leading-snug">
                    {card.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Assistant Conversation (shown once user asks a question) */}
        {hasConversation && (
          <div className="pt-3 border-t border-[#F1F5F9] space-y-3">
            {project.messages.map((msg) => {
              const isUser = msg.role === 'user';
              const linkedChanges = (msg.proposedChangeIds || [])
                .map((id) => project.proposedChanges.find((c) => c.id === id))
                .filter((c): c is NonNullable<typeof c> => Boolean(c));

              return (
                <div key={msg.id} className={isUser ? 'flex justify-end' : 'flex justify-start'}>
                  <div
                    className={
                      isUser
                        ? 'max-w-[90%] rounded-xl bg-[#EFF8FF] border border-[#BAE6FD] text-[#0F172A] px-3 py-2 text-[12.5px] leading-relaxed'
                        : 'w-full rounded-xl bg-[#FAFBFD] border border-[#E6EAF0] text-[#1E293B] px-3 py-2.5 text-[12.5px]'
                    }
                  >
                    {isUser ? (
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                    ) : (
                      <MarkdownLite content={msg.content} />
                    )}

                    {!isUser && msg.referencedReqCodes && msg.referencedReqCodes.length > 0 && (
                      <div className="mt-2 pt-2 border-t border-[#E6EAF0] flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-[11px] text-[#64748B]">Related:</span>
                        {msg.referencedReqCodes
                          .filter((code) => reqTitleMap.has(code))
                          .slice(0, 4)
                          .map((code) => (
                            <button
                              key={code}
                              type="button"
                              onClick={() => onFocusRequirement(code)}
                              className="text-[11.5px] font-medium text-[#0284C7] hover:underline text-left"
                            >
                              {reqTitleMap.get(code)}
                            </button>
                          ))}
                      </div>
                    )}

                    {!isUser && linkedChanges.length > 0 && (
                      <div className="mt-2 pt-2 border-t border-[#E6EAF0] space-y-2">
                        {linkedChanges.map((change) => (
                          <div
                            key={change.id}
                            className="bg-white border border-[#E2E8F0] rounded-lg p-2.5 text-[11.5px]"
                          >
                            <p className="font-semibold text-[#0F172A] leading-snug">
                              {change.summary}
                            </p>
                            <p className="text-[#64748B] mt-0.5 leading-snug">{change.rationale}</p>
                            {change.status === 'Pending' ? (
                              <div className="mt-2 flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={resolvingId === change.id}
                                  onClick={() => void handleResolveChange(change.id, 'accept')}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#0284C7] text-white font-medium hover:bg-[#0369A1] disabled:opacity-50"
                                >
                                  <Check className="w-3 h-3" />
                                  Accept
                                </button>
                                <button
                                  type="button"
                                  disabled={resolvingId === change.id}
                                  onClick={() => void handleResolveChange(change.id, 'reject')}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#CBD5E1] text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-50"
                                >
                                  <XCircle className="w-3 h-3" />
                                  Reject
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onNavigateTab('clarify')}
                                  className="ml-auto inline-flex items-center gap-0.5 text-[#0284C7] hover:underline"
                                >
                                  Review
                                  <ArrowRight className="w-3 h-3" />
                                </button>
                              </div>
                            ) : (
                              <p className="mt-1 text-[11px] text-[#64748B]">
                                {change.status === 'Accepted' ? 'Accepted' : 'Rejected'}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="mt-1.5 text-[10.5px] text-[#94A3B8] flex items-center justify-between gap-2 tabular-nums">
                      <span>
                        {TAB_LABELS[msg.activeTab]} ·{' '}
                        {new Date(msg.createdAt).toLocaleTimeString([], {
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </span>
                      {!isUser && (
                        <button
                          type="button"
                          onClick={() => toggleSpeak(msg.id, msg.content)}
                          className="p-0.5 hover:text-[#0284C7]"
                          title={speakingMsgId === msg.id ? 'Stop reading' : 'Read reply aloud'}
                          aria-label={speakingMsgId === msg.id ? 'Stop reading' : 'Read reply aloud'}
                        >
                          {speakingMsgId === msg.id ? (
                            <VolumeX className="w-3.5 h-3.5 text-[#0284C7]" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            {isSending && (
              <div className="flex items-center gap-2 text-[12px] text-[#64748B]">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0284C7]" />
                <span>Thinking...</span>
              </div>
            )}
            <div ref={endRef} />
          </div>
        )}

        {/* Tips for better results soft lavender card matching screenshot */}
        <section className="rounded-2xl bg-[#F4F5FB] p-4 space-y-3.5">
          <h3 className="text-[13.5px] font-bold text-[#0F172A]">Tips for better results</h3>
          <ul className="space-y-3">
            {TIPS.map((tip) => {
              const Icon = tip.icon;
              return (
                <li key={tip.title} className="flex items-start gap-3">
                  <Icon className="w-4 h-4 text-[#6366F1] shrink-0 mt-0.5" />
                  <div className="min-w-0 leading-snug">
                    <p className="text-[12.5px] font-semibold text-[#1E293B]">{tip.title}</p>
                    <p className="text-[11.5px] text-[#64748B] mt-0.5">{tip.body}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        {/* View quick guide button matching screenshot */}
        <button
          type="button"
          onClick={onOpenGuide}
          className="w-full py-2.5 px-4 rounded-xl border border-[#E6EAF0] bg-white hover:bg-[#FAFBFD] text-[13px] font-medium text-[#1E293B] inline-flex items-center justify-center gap-2 transition-colors"
        >
          <BookOpen className="w-4 h-4 text-[#475569]" />
          <span>View quick guide</span>
        </button>
      </div>

      {/* Compact Assistant Composer */}
      <div className="px-4 py-3 border-t border-[#EEF1F6] bg-white shrink-0">
        <div className="flex items-center gap-1.5 border border-[#E2E8F0] rounded-xl px-2.5 py-1.5 bg-[#FAFBFD] focus-within:bg-white focus-within:border-[#0EA5E9] transition-colors">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp,.gif,.mp3,.wav,.m4a,.ogg,.webm"
            onChange={handleFileSelect}
            className="hidden"
          />
          <button
            type="button"
            disabled={isUploading}
            onClick={() => fileInputRef.current?.click()}
            className="p-1.5 text-[#64748B] hover:text-[#0F172A] rounded-lg"
            title="Attach file"
            aria-label="Attach file"
          >
            {isUploading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0284C7]" />
            ) : (
              <Paperclip className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            disabled={voice.isTranscribing}
            onClick={voice.toggleRecording}
            className={`p-1.5 rounded-lg ${
              voice.isRecording
                ? 'text-[#DC2626] bg-[#FEF2F2]'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
            title={voice.isRecording ? 'Stop recording' : 'Record voice'}
            aria-label={voice.isRecording ? 'Stop recording' : 'Record voice'}
          >
            {voice.isRecording ? (
              <Square className="w-3.5 h-3.5 fill-current" />
            ) : (
              <Mic className="w-3.5 h-3.5" />
            )}
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder="Ask assistant..."
            className="flex-1 min-w-0 bg-transparent text-[13px] text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none"
          />
          <button
            type="button"
            disabled={!input.trim() || isSending}
            onClick={() => void handleSend()}
            aria-label="Send to Project Assistant"
            className="w-7 h-7 rounded-lg bg-[#0EA5E9] hover:bg-[#0284C7] disabled:opacity-40 text-white inline-flex items-center justify-center shrink-0 transition-colors"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop: docked crisp white right panel */}
      <aside
        aria-label="Project Assistant"
        className="hidden xl:flex xl:flex-col w-[312px] shrink-0 h-[calc(100vh-60px)] sticky top-[60px] self-start border-l border-[#E6EAF0] bg-white"
      >
        {panelContent}
      </aside>

      {/* Smaller desktop / tablet / mobile: slide-over drawer */}
      <div className="xl:hidden fixed inset-0 z-50 flex justify-end">
        <button
          type="button"
          aria-label="Close Project Assistant backdrop"
          onClick={onClose}
          className="flex-1 bg-[#061320]/45"
        />
        <aside
          aria-label="Project Assistant"
          className="w-[min(100vw-2.5rem,350px)] h-full bg-white border-l border-[#E6EAF0] shadow-2xl flex flex-col"
        >
          {panelContent}
        </aside>
      </div>
    </>
  );
}

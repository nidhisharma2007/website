import React, { useEffect, useRef, useState } from 'react';
import {
  Send,
  Mic,
  Square,
  Paperclip,
  FileText,
  Image as ImageIcon,
  AudioLines,
  Loader2,
  ArrowRight,
  X,
  Eye,
  LayoutGrid,
  List,
  Plus,
  PlayCircle,
  Sparkles,
  CheckCheck,
  Maximize2,
  RefreshCw,
  MessageSquare,
} from 'lucide-react';
import type { ChatAttachmentRef, ProjectSource, ProjectState } from '../../shared/types';
import { api } from '../lib/api';
import { useVoiceRecorder } from '../hooks/useVoiceRecorder';
import { MarkdownLite } from './MarkdownLite';
import { ImageLightboxModal, getVisualSources } from './VisualGallery';

interface RequestTabProps {
  project: ProjectState;
  onProjectUpdate: (project: ProjectState) => void;
  onNavigateAnalysis: () => void;
  onOpenGuide: () => void;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

const ALLOWED_EXTENSIONS = [
  '.pdf',
  '.docx',
  '.txt',
  '.md',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.mp3',
  '.wav',
  '.m4a',
  '.ogg',
  '.webm',
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function AttachmentIcon({ type }: { type: ProjectSource['type'] }) {
  if (type === 'image') return <ImageIcon className="w-4 h-4 text-[#0284C7] shrink-0" />;
  if (type === 'audio' || type === 'voice')
    return <AudioLines className="w-4 h-4 text-[#B45309] shrink-0" />;
  return <FileText className="w-4 h-4 text-[#4F46E5] shrink-0" />;
}

export function RequestTab({
  project,
  onProjectUpdate,
  onNavigateAnalysis,
  onOpenGuide,
  onError,
  onNotice,
}: RequestTabProps) {
  const [draft, setDraft] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<ChatAttachmentRef[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [previewSource, setPreviewSource] = useState<ProjectSource | null>(null);
  const [lightboxSource, setLightboxSource] = useState<ProjectSource | null>(null);
  const [attachmentsView, setAttachmentsView] = useState<'gallery' | 'list'>('gallery');
  const [composerMode, setComposerMode] = useState<'text' | 'voice' | 'record'>('text');
  const [replacingSourceId, setReplacingSourceId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const messages = project.requestMessages || [];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isSending]);

  const voice = useVoiceRecorder({
    projectId: project.id,
    onTranscript: (text) => {
      setDraft((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
      setComposerMode('text');
      onNotice('Voice transcribed into your message.');
    },
    onError,
  });

  async function handleFiles(fileList: File[]) {
    if (fileList.length === 0) return;
    const invalid = fileList.find((f) => {
      const dot = f.name.lastIndexOf('.');
      const ext = dot >= 0 ? f.name.slice(dot).toLowerCase() : '';
      return !ALLOWED_EXTENSIONS.includes(ext);
    });
    if (invalid) {
      onError(
        `Unsupported format for "${invalid.name}". Supported: PDF, DOCX, TXT, MD, PNG, JPG, WEBP, GIF, MP3, WAV, M4A, OGG, WEBM.`
      );
      return;
    }
    const oversized = fileList.find((f) => f.size > 12 * 1024 * 1024);
    if (oversized) {
      onError(`"${oversized.name}" exceeds the 12 MB file limit.`);
      return;
    }

    setIsUploading(true);
    try {
      const res = await api.uploadFiles(project.id, fileList, false);
      onProjectUpdate(res.project);
      const newRefs: ChatAttachmentRef[] = res.addedSources.map((s) => ({
        sourceId: s.id,
        name: s.title,
        type: s.type,
        mimeType: s.mimeType,
        sizeBytes: s.sizeBytes,
        previewDataUrl: s.previewDataUrl,
      }));
      setPendingAttachments((prev) => [...prev, ...newRefs]);
      if (res.warnings?.length) {
        onError(res.warnings.join(' '));
      } else {
        onNotice(
          `Added: ${res.addedSources.map((s) => s.title).join(', ')}. Ready to send or analyse.`
        );
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to process attachment.');
    } finally {
      setIsUploading(false);
    }
  }

  async function handleRemovePending(sourceId: string) {
    setPendingAttachments((prev) => prev.filter((a) => a.sourceId !== sourceId));
    try {
      const res = await api.deleteSource(project.id, sourceId);
      onProjectUpdate(res.project);
    } catch {
      // Ignore cleanup error if already removed
    }
  }

  async function handleSend() {
    const trimmed = draft.trim();
    if ((!trimmed && pendingAttachments.length === 0) || isSending) return;
    setIsSending(true);
    const toSendAttachments = [...pendingAttachments];
    setDraft('');
    setPendingAttachments([]);
    try {
      const res = await api.sendRequestMessage(project.id, {
        text: trimmed,
        sourceType: 'text',
        attachments: toSendAttachments,
      });
      onProjectUpdate(res.project);
    } catch (err) {
      setDraft(trimmed);
      setPendingAttachments(toSendAttachments);
      onError(err instanceof Error ? err.message : 'Could not send message.');
    } finally {
      setIsSending(false);
    }
  }

  async function handleAnalyse() {
    if (isAnalyzing) return;
    setIsAnalyzing(true);
    try {
      let current = project;
      if (draft.trim() || pendingAttachments.length > 0) {
        const res = await api.sendRequestMessage(project.id, {
          text: draft.trim(),
          sourceType: 'text',
          attachments: pendingAttachments,
        });
        current = res.project;
        onProjectUpdate(current);
        setDraft('');
        setPendingAttachments([]);
      }

      if (current.sources.length === 0) {
        onError('Describe your project or attach a file before analysing.');
        setIsAnalyzing(false);
        return;
      }

      const analyzed = await api.analyzeProject(current.id);
      onProjectUpdate(analyzed.project);
      onNotice('Project analysed. Ready to continue to Analysis.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Project analysis failed.');
    } finally {
      setIsAnalyzing(false);
    }
  }

  async function handleDeleteSource(sourceId: string) {
    try {
      const res = await api.deleteSource(project.id, sourceId);
      onProjectUpdate(res.project);
      if (previewSource?.id === sourceId) setPreviewSource(null);
      if (lightboxSource?.id === sourceId) setLightboxSource(null);
      setPendingAttachments((prev) => prev.filter((a) => a.sourceId !== sourceId));
      onNotice('Removed attachment.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not remove attachment.');
    }
  }

  async function handleReplaceImageFile(file: File) {
    const oldId = replacingSourceId;
    setReplacingSourceId(null);
    if (!oldId) return;
    setIsUploading(true);
    try {
      const uploaded = await api.uploadFiles(project.id, [file], false);
      let latest = uploaded.project;
      if (uploaded.addedSources.length > 0) {
        const deleted = await api.deleteSource(project.id, oldId);
        latest = deleted.project;
        onNotice(`Replaced image with "${uploaded.addedSources[0].title}".`);
      }
      onProjectUpdate(latest);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not replace image.');
    } finally {
      setIsUploading(false);
    }
  }

  const uploadedAttachments = project.sources.filter(
    (s) => !s.isClarification && (s.type === 'document' || s.type === 'image' || s.type === 'audio')
  );
  const visualImages = getVisualSources(uploadedAttachments);
  const nonImageAttachments = uploadedAttachments.filter(
    (s) => !(s.type === 'image' && Boolean(s.previewDataUrl))
  );
  const canAnalyse = project.sources.length > 0 || draft.trim().length > 0;
  const hasAnalysis = Boolean(project.meta.lastAnalyzedAt);

  return (
    <div
      className="flex flex-col h-[calc(100vh-112px)] lg:h-[calc(100vh-60px)] max-w-[960px] mx-auto px-4 sm:px-7 pt-5 pb-4"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        void handleFiles(Array.from(e.dataTransfer.files));
      }}
    >
      {/* Hidden File Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={ALLOWED_EXTENSIONS.join(',')}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          void handleFiles(files);
        }}
        className="hidden"
      />
      <input
        ref={replaceInputRef}
        type="file"
        accept=".png,.jpg,.jpeg,.webp,.gif"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void handleReplaceImageFile(file);
        }}
        className="hidden"
      />

      {/* Top Stage Header matching screenshot */}
      <div className="flex items-start justify-between gap-4 pb-4 shrink-0">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="w-7 h-7 rounded-full bg-[#0EA5E9] text-white text-[13px] font-bold inline-flex items-center justify-center shrink-0 tabular-nums">
              1
            </span>
            <h1 className="text-[20px] sm:text-[22px] font-bold tracking-tight text-[#0F172A] leading-tight">
              Request
            </h1>
            <span className="text-[13.5px] font-semibold text-[#0284C7]">
              Start the conversation
            </span>
          </div>
          <p className="text-[13.5px] text-[#64748B] pl-0 sm:pl-9.5">
            Tell me about your project. You can type, speak, or upload files and images.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenGuide}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#DCE2EC] bg-white hover:bg-[#F8FAFC] text-[13px] font-medium text-[#0F172A] transition-colors shrink-0 shadow-[0_1px_2px_rgba(15,23,42,0.03)] whitespace-nowrap"
        >
          <PlayCircle className="w-4 h-4 text-[#475569]" />
          <span className="hidden sm:inline">How it works</span>
        </button>
      </div>

      {/* Scrollable Center Flow: Messages + References Gallery */}
      <div className="flex-1 overflow-y-auto panel-scroll space-y-5 pr-1 pb-4">
        {/* Conversation Stream */}
        <div className="space-y-4">
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            const timeLabel = new Date(msg.createdAt).toLocaleTimeString([], {
              hour: 'numeric',
              minute: '2-digit',
            });
            const isPostAnalysis =
              !isUser &&
              hasAnalysis &&
              (msg.content.includes('Continue to Analysis') ||
                msg.content.includes('Continue to Review'));

            if (isUser) {
              return (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[82%] sm:max-w-[66%] rounded-2xl bg-[#EFF8FF] border border-[#BAE6FD] text-[#0F172A] px-5 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-2">
                    <p className="text-[14.5px] leading-relaxed whitespace-pre-wrap">
                      {msg.content}
                    </p>
                    {msg.attachments && msg.attachments.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {msg.attachments.map((att) => {
                          const src = project.sources.find((s) => s.id === att.sourceId);
                          return (
                            <button
                              key={att.sourceId}
                              type="button"
                              onClick={() => {
                                if (!src) return;
                                if (src.type === 'image' && src.previewDataUrl) {
                                  setLightboxSource(src);
                                } else {
                                  setPreviewSource(src);
                                }
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-white/80 border border-[#BAE6FD] px-2 py-1 text-[11.5px] text-[#0F172A] hover:bg-white transition-colors"
                            >
                              {att.previewDataUrl ? (
                                <img
                                  src={att.previewDataUrl}
                                  alt={att.name}
                                  className="w-5 h-5 rounded object-cover"
                                />
                              ) : (
                                <AttachmentIcon type={att.type} />
                              )}
                              <span className="max-w-[160px] truncate">{att.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <div className="flex items-center justify-end gap-1.5 text-[11px] text-[#64748B] tabular-nums">
                      <span>{timeLabel}</span>
                      <CheckCheck className="w-3.5 h-3.5 text-[#0284C7]" />
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <div key={msg.id} className="flex items-start gap-3">
                <div
                  aria-hidden="true"
                  className="w-8 h-8 rounded-full bg-[#0EA5E9] text-white font-bold text-[14px] flex items-center justify-center shrink-0 mt-1 font-display shadow-[0_2px_8px_rgba(14,165,233,0.28)]"
                >
                  B
                </div>
                <div className="max-w-[82%] sm:max-w-[66%] space-y-0">
                  <div className="inline-block bg-white border border-b-0 border-[#E6EAF0] rounded-t-lg px-3 py-1 text-[12px] font-bold text-[#0F172A] -mb-[1px] relative z-10">
                    BriefReady AI
                  </div>
                  <div className="bg-white border border-[#E6EAF0] rounded-2xl rounded-tl-none px-5 py-4 shadow-[0_2px_8px_rgba(15,23,42,0.04)] space-y-2.5">
                    <MarkdownLite
                      content={msg.content}
                      className="text-[14.5px] text-[#1E293B] leading-relaxed"
                    />
                    {isPostAnalysis && (
                      <div className="pt-2 border-t border-[#F1F5F9]">
                        <button
                          type="button"
                          onClick={onNavigateAnalysis}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-semibold rounded-lg bg-[#0284C7] text-white hover:bg-[#0369A1] transition-colors"
                        >
                          <span>Continue to Analysis</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                    <p className="text-[11px] text-[#94A3B8] tabular-nums">{timeLabel}</p>
                  </div>
                </div>
              </div>
            );
          })}

          {isSending && (
            <div className="flex items-center gap-2 text-[13px] text-[#475569] pl-11">
              <Loader2 className="w-4 h-4 animate-spin text-[#0284C7]" />
              <span>Saving your message...</span>
            </div>
          )}
        </div>

        {/* Your References & Attachments Card (Masonry Gallery + List Toggle) */}
        <section className="bg-white border border-[#E6EAF0] rounded-2xl p-4 sm:p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[14.5px] font-bold text-[#0F172A] tabular-nums">
              Your references &amp; attachments ({uploadedAttachments.length})
            </h2>

            <div className="flex items-center gap-2">
              {uploadedAttachments.length > 0 && (
                <div className="inline-flex items-center p-0.5 rounded-lg bg-[#F1F5F9] border border-[#E2E8F0]">
                  <button
                    type="button"
                    onClick={() => setAttachmentsView('gallery')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[12px] font-medium transition-colors ${
                      attachmentsView === 'gallery'
                        ? 'bg-[#E0F2FE] text-[#0369A1] shadow-xs'
                        : 'text-[#64748B] hover:text-[#0F172A]'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span>Gallery</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAttachmentsView('list')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[12px] font-medium transition-colors ${
                      attachmentsView === 'list'
                        ? 'bg-[#E0F2FE] text-[#0369A1] shadow-xs'
                        : 'text-[#64748B] hover:text-[#0F172A]'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                    <span>List</span>
                  </button>
                </div>
              )}

              <button
                type="button"
                disabled={isUploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCE2EC] bg-white hover:bg-[#F8FAFC] text-[12.5px] font-medium text-[#0F172A] transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                {isUploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0284C7]" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
                <span>Add more</span>
              </button>
            </div>
          </div>

          {uploadedAttachments.length === 0 ? (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-7 px-4 rounded-xl border border-dashed border-[#CBD5E1] bg-[#FAFBFD] hover:border-[#0284C7] hover:bg-[#F0F9FF] transition-colors flex flex-col items-center justify-center gap-1.5 text-center"
            >
              <ImageIcon className="w-6 h-6 text-[#94A3B8]" />
              <p className="text-[13.5px] font-medium text-[#334155]">
                Drop screenshots, sketches, PDFs, DOCX, or audio here
              </p>
              <p className="text-[12px] text-[#94A3B8]">
                Click to browse · Up to 12 MB per file
              </p>
            </button>
          ) : attachmentsView === 'gallery' ? (
            <div className="space-y-4">
              {visualImages.length > 0 && (
                <div className="columns-1 sm:columns-2 lg:columns-3 gap-3.5">
                  {visualImages.map((src) => (
                    <figure
                      key={src.id}
                      className="group break-inside-avoid mb-3.5 bg-white border border-[#E6EAF0] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:shadow-[0_6px_20px_rgba(15,23,42,0.08)] transition-shadow duration-200"
                    >
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => setLightboxSource(src)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setLightboxSource(src);
                          }
                        }}
                        className="relative bg-[#F8FAFC] cursor-zoom-in overflow-hidden"
                      >
                        <img
                          src={src.previewDataUrl}
                          alt={src.title}
                          loading="lazy"
                          className="w-full h-auto block transition-transform duration-300 ease-out group-hover:scale-[1.02]"
                        />

                        {/* Top-right clean remove button matching screenshot */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteSource(src.id);
                          }}
                          aria-label={`Remove ${src.title}`}
                          title="Remove"
                          className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-white/95 hover:bg-white text-[#334155] hover:text-[#DC2626] shadow-sm border border-[#E2E8F0] inline-flex items-center justify-center transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>

                        {/* Hover actions */}
                        <div className="absolute bottom-2 right-2 flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                          <span
                            className="w-7 h-7 rounded-lg bg-white/95 text-[#0F172A] shadow-sm inline-flex items-center justify-center"
                            title="Enlarge"
                          >
                            <Maximize2 className="w-3.5 h-3.5" />
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setReplacingSourceId(src.id);
                              replaceInputRef.current?.click();
                            }}
                            aria-label={`Replace ${src.title}`}
                            title="Replace image"
                            className="w-7 h-7 rounded-lg bg-white/95 text-[#0F172A] hover:text-[#0284C7] shadow-sm inline-flex items-center justify-center"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <figcaption className="px-3 py-2.5 border-t border-[#F1F5F9]">
                        <p className="text-[12.5px] font-semibold text-[#0F172A] truncate">
                          {src.title}
                        </p>
                        <p className="text-[11px] text-[#94A3B8] tabular-nums mt-0.5">
                          {formatBytes(src.sizeBytes)}
                        </p>
                      </figcaption>
                    </figure>
                  ))}
                </div>
              )}

              {nonImageAttachments.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {nonImageAttachments.map((src) => (
                    <div
                      key={src.id}
                      className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#FAFBFD] border border-[#E6EAF0]"
                    >
                      <span className="w-9 h-9 rounded-lg bg-white border border-[#E6EAF0] inline-flex items-center justify-center shrink-0">
                        <AttachmentIcon type={src.type} />
                      </span>
                      <button
                        type="button"
                        onClick={() => setPreviewSource(src)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="text-[12.5px] font-semibold text-[#0F172A] truncate hover:text-[#0284C7]">
                          {src.title}
                        </p>
                        <p className="text-[11px] text-[#94A3B8] tabular-nums">
                          {formatBytes(src.sizeBytes)}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteSource(src.id)}
                        className="p-1 text-[#94A3B8] hover:text-[#DC2626] rounded shrink-0"
                        aria-label={`Remove ${src.title}`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="divide-y divide-[#F1F5F9] border border-[#E6EAF0] rounded-xl overflow-hidden">
              {uploadedAttachments.map((src) => {
                const isImg = src.type === 'image' && Boolean(src.previewDataUrl);
                return (
                  <div
                    key={src.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-white hover:bg-[#FAFBFD] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => (isImg ? setLightboxSource(src) : setPreviewSource(src))}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left"
                    >
                      {isImg ? (
                        <img
                          src={src.previewDataUrl}
                          alt={src.title}
                          className="w-10 h-10 rounded-lg object-cover border border-[#E2E8F0] shrink-0"
                        />
                      ) : (
                        <span className="w-10 h-10 rounded-lg bg-[#F1F5F9] inline-flex items-center justify-center shrink-0">
                          <AttachmentIcon type={src.type} />
                        </span>
                      )}
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold text-[#0F172A] truncate">
                          {src.title}
                        </p>
                        <p className="text-[11.5px] text-[#64748B] tabular-nums">
                          {src.type.charAt(0).toUpperCase() + src.type.slice(1)} ·{' '}
                          {formatBytes(src.sizeBytes)}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => (isImg ? setLightboxSource(src) : setPreviewSource(src))}
                        className="p-1.5 text-[#64748B] hover:text-[#0F172A] rounded-lg hover:bg-[#F1F5F9]"
                        aria-label={`Preview ${src.title}`}
                        title="Preview"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      {isImg && (
                        <button
                          type="button"
                          onClick={() => {
                            setReplacingSourceId(src.id);
                            replaceInputRef.current?.click();
                          }}
                          className="p-1.5 text-[#64748B] hover:text-[#0284C7] rounded-lg hover:bg-[#F0F9FF]"
                          aria-label={`Replace ${src.title}`}
                          title="Replace"
                        >
                          <RefreshCw className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleDeleteSource(src.id)}
                        className="p-1.5 text-[#64748B] hover:text-[#DC2626] rounded-lg hover:bg-[#FEF2F2]"
                        aria-label={`Remove ${src.title}`}
                        title="Remove"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <div ref={bottomRef} />
      </div>

      {/* Bottom Input & Analyse Action Dock matching screenshot */}
      <div className="pt-3 border-t border-[#E6EAF0] shrink-0">
        <div className="grid grid-cols-1 md:grid-cols-[1fr_205px] gap-4 items-center">
          {/* Left Composer */}
          <div className="space-y-2.5 min-w-0">
            {/* Mode Tabs: Text / Voice / Attach / Record */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setComposerMode('text');
                  textareaRef.current?.focus();
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12.5px] font-semibold transition-colors ${
                  composerMode === 'text' && !voice.isRecording
                    ? 'bg-[#E0F2FE] text-[#0369A1]'
                    : 'bg-white border border-[#E2E8F0] text-[#475569] hover:bg-[#F8FAFC]'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Text</span>
              </button>

              <button
                type="button"
                disabled={voice.isTranscribing}
                onClick={() => {
                  setComposerMode('voice');
                  voice.toggleRecording();
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12.5px] font-medium transition-colors ${
                  voice.isRecording && composerMode !== 'record'
                    ? 'bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626]'
                    : 'bg-white border border-[#E2E8F0] text-[#475569] hover:bg-[#F8FAFC]'
                }`}
              >
                {voice.isRecording && composerMode !== 'record' ? (
                  <>
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span className="tabular-nums">Stop ({voice.seconds}s)</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-3.5 h-3.5" />
                    <span>Voice</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isUploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#E2E8F0] text-[12.5px] font-medium text-[#475569] hover:bg-[#F8FAFC] transition-colors disabled:opacity-50"
              >
                {isUploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0284C7]" />
                ) : (
                  <Paperclip className="w-3.5 h-3.5" />
                )}
                <span>Attach</span>
              </button>

              <button
                type="button"
                disabled={voice.isTranscribing}
                onClick={() => {
                  setComposerMode('record');
                  voice.toggleRecording();
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12.5px] font-medium transition-colors ${
                  voice.isRecording && composerMode === 'record'
                    ? 'bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626]'
                    : 'bg-white border border-[#E2E8F0] text-[#475569] hover:bg-[#F8FAFC]'
                }`}
              >
                {voice.isTranscribing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0284C7]" />
                ) : voice.isRecording && composerMode === 'record' ? (
                  <Square className="w-3.5 h-3.5 fill-current" />
                ) : (
                  <AudioLines className="w-3.5 h-3.5" />
                )}
                <span>
                  {voice.isTranscribing
                    ? 'Transcribing...'
                    : voice.isRecording && composerMode === 'record'
                      ? `Stop (${voice.seconds}s)`
                      : 'Record'}
                </span>
              </button>
            </div>

            {/* White Rounded Composer Box */}
            <div
              className={`bg-white border rounded-2xl transition-colors shadow-[0_1px_3px_rgba(15,23,42,0.04)] ${
                isDragging
                  ? 'border-[#0EA5E9] ring-2 ring-[#0EA5E9]/20'
                  : 'border-[#E2E8F0] focus-within:border-[#0EA5E9]'
              }`}
            >
              {pendingAttachments.length > 0 && (
                <div className="px-3.5 pt-2.5 flex flex-wrap gap-1.5">
                  {pendingAttachments.map((att) => (
                    <span
                      key={att.sourceId}
                      className="inline-flex items-center gap-1.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg px-2 py-1 text-[11.5px] text-[#0F172A]"
                    >
                      <span className="max-w-[140px] truncate">{att.name}</span>
                      <button
                        type="button"
                        onClick={() => void handleRemovePending(att.sourceId)}
                        className="text-[#94A3B8] hover:text-[#DC2626]"
                        aria-label={`Remove ${att.name}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="flex items-end gap-2 px-3.5 py-2.5">
                <textarea
                  ref={textareaRef}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                  rows={2}
                  placeholder={
                    isDragging ? 'Drop your files here...' : 'Type your message...'
                  }
                  className="flex-1 resize-none bg-transparent text-[14px] text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none leading-relaxed"
                />
                <button
                  type="button"
                  disabled={(!draft.trim() && pendingAttachments.length === 0) || isSending}
                  onClick={() => void handleSend()}
                  aria-label="Send message"
                  className="w-10 h-10 rounded-xl bg-[#0EA5E9] hover:bg-[#0284C7] disabled:opacity-40 text-white inline-flex items-center justify-center shrink-0 transition-colors shadow-[0_2px_8px_rgba(14,165,233,0.28)]"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
              <p className="px-3.5 pb-2.5 text-[11px] text-[#94A3B8]">
                You can speak in English, Hindi or Hinglish. Press Enter to send.
              </p>
            </div>
          </div>

          {/* Right Analyse Action Column */}
          <div className="md:border-l md:border-[#E6EAF0] md:pl-4 flex flex-col items-stretch justify-center gap-2 text-center">
            <button
              type="button"
              disabled={!canAnalyse || isAnalyzing}
              onClick={() => void handleAnalyse()}
              className="w-full h-11 rounded-xl bg-[#0EA5E9] hover:bg-[#0284C7] disabled:opacity-45 text-white text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 transition-colors shadow-[0_4px_14px_rgba(14,165,233,0.25)] whitespace-nowrap"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Analysing...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>{hasAnalysis ? 'Re-analyse' : 'Analyse Project'}</span>
                </>
              )}
            </button>

            {hasAnalysis ? (
              <button
                type="button"
                onClick={onNavigateAnalysis}
                className="text-[12px] font-semibold text-[#0284C7] hover:underline inline-flex items-center justify-center gap-1"
              >
                <span>Continue to Analysis</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <p className="text-[11.5px] text-[#64748B] leading-snug">
                We&apos;ll analyse everything and prepare your project overview.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Document / Audio Preview Modal */}
      {previewSource && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#061320]/60"
          onClick={() => setPreviewSource(null)}
        >
          <div
            className="bg-white rounded-2xl border border-[#E6EAF0] max-w-[640px] w-full max-h-[82vh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-[#EEF1F5] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-[14.5px] font-semibold text-[#0F172A] truncate">
                  {previewSource.title}
                </h3>
                <p className="text-[12px] text-[#64748B] tabular-nums">
                  {previewSource.type.charAt(0).toUpperCase() + previewSource.type.slice(1)} ·{' '}
                  {formatBytes(previewSource.sizeBytes)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewSource(null)}
                className="p-1.5 text-[#64748B] hover:text-[#0F172A] rounded-lg"
                aria-label="Close preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto panel-scroll space-y-2">
              <p className="text-[12px] font-semibold text-[#0F172A]">Extracted content</p>
              <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3.5 text-[13px] text-[#334155] whitespace-pre-wrap leading-relaxed">
                {previewSource.originalText}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Image Lightbox Modal */}
      <ImageLightboxModal source={lightboxSource} onClose={() => setLightboxSource(null)} />
    </div>
  );
}

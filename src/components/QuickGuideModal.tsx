import React, { useEffect } from 'react';
import { X, MessageSquareText, Eye, HelpCircle, Share2, FileText, Search } from 'lucide-react';

interface QuickGuideModalProps {
  open: boolean;
  onClose: () => void;
}

const GUIDE_STEPS = [
  {
    num: 1,
    title: 'Request',
    description:
      'Describe your idea in plain words using text, voice, documents (PDF, DOCX, TXT), audio, or reference images. Partial or mixed-language notes are completely fine.',
    icon: MessageSquareText,
  },
  {
    num: 2,
    title: 'Analysis',
    description:
      'BriefReady summarizes what it understood, identifies relevant perspectives, and highlights where details are missing or need attention.',
    icon: Search,
  },
  {
    num: 3,
    title: 'Evidence',
    description:
      'Every requirement is traced directly back to your original wording or visual reference so nothing is assumed silently.',
    icon: Eye,
  },
  {
    num: 4,
    title: 'Clarify',
    description:
      'Answer focused questions to fill gaps. Proposed changes are always shown side by side for you to accept or reject.',
    icon: HelpCircle,
  },
  {
    num: 5,
    title: 'Graph',
    description:
      'Explore how requirements, dependencies, and conflicts connect visually so you see what a change could affect.',
    icon: Share2,
  },
  {
    num: 6,
    title: 'Brief',
    description:
      'Generate, edit, and export a structured project brief (DOCX or PDF) separating confirmed scope from pending items.',
    icon: FileText,
  },
];

export function QuickGuideModal({ open, onClose }: QuickGuideModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#061320]/60 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="How BriefReady works"
    >
      <div
        className="bg-white rounded-2xl border border-[#E6EAF0] shadow-2xl max-w-[680px] w-full max-h-[86vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#EEF1F6] flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="text-[17px] font-bold text-[#0F172A]">How BriefReady works</h2>
            <p className="text-[13px] text-[#64748B]">
              Six guided steps from rough idea to clear, shareable project brief
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9]"
            aria-label="Close guide"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto panel-scroll grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {GUIDE_STEPS.map((step) => {
            const Icon = step.icon;
            return (
              <div
                key={step.num}
                className="rounded-xl border border-[#E6EAF0] bg-[#FAFBFD] p-4 space-y-1.5"
              >
                <div className="flex items-center gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-[#0284C7] text-white text-[11.5px] font-semibold inline-flex items-center justify-center shrink-0 tabular-nums">
                    {step.num}
                  </span>
                  <h3 className="text-[14px] font-semibold text-[#0F172A]">{step.title}</h3>
                  <Icon className="w-3.5 h-3.5 text-[#64748B] ml-auto shrink-0" />
                </div>
                <p className="text-[12.5px] text-[#475569] leading-relaxed">{step.description}</p>
              </div>
            );
          })}
        </div>

        <div className="px-6 py-3.5 border-t border-[#EEF1F6] bg-[#FAFBFD] flex items-center justify-between gap-4 shrink-0">
          <p className="text-[12px] text-[#64748B]">
            Switch between stages anytime without losing your progress.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-[13px] font-semibold transition-colors whitespace-nowrap"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}

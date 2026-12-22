import path from 'path';
import mammoth from 'mammoth';
import { APP_CONFIG } from '../config.js';
import type { SourceType } from '../../shared/types.js';
import { generateText, transcribeAudioBase64, type ContentBlock } from './llmService.js';

export interface ProcessedUploadResult {
  type: SourceType;
  title: string;
  mimeType: string;
  sizeBytes: number;
  originalText: string;
  extractedSummary: string;
  languageDetected: string;
  binaryBase64?: string;
  previewDataUrl?: string;
}

const AUDIO_EXTS = ['.mp3', '.wav', '.m4a', '.ogg', '.webm'];
const IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.webp', '.gif'];
const DOC_EXTS = ['.pdf', '.docx', '.txt', '.md'];

export function validateUploadFile(
  file: Express.Multer.File
): { ok: true; kind: SourceType } | { ok: false; error: string } {
  if (!file) {
    return { ok: false, error: 'No file provided.' };
  }
  if (file.size === 0) {
    return { ok: false, error: `"${file.originalname}" is empty.` };
  }
  if (file.size > APP_CONFIG.maxUploadBytes) {
    const maxMb = Math.round(APP_CONFIG.maxUploadBytes / (1024 * 1024));
    return { ok: false, error: `"${file.originalname}" exceeds the ${maxMb} MB size limit.` };
  }

  const ext = path.extname(file.originalname).toLowerCase();
  if (!APP_CONFIG.allowedExtensions.includes(ext)) {
    return {
      ok: false,
      error: `Unsupported file type "${ext || file.mimetype}". Supported: PDF, DOCX, TXT, MD, PNG, JPG, WEBP, GIF, MP3, WAV, M4A, OGG, WEBM.`,
    };
  }

  if (APP_CONFIG.allowedAudioMimeTypes.includes(file.mimetype) || AUDIO_EXTS.includes(ext)) {
    return { ok: true, kind: 'audio' };
  }

  if (APP_CONFIG.allowedImageMimeTypes.includes(file.mimetype) || IMAGE_EXTS.includes(ext)) {
    return { ok: true, kind: 'image' };
  }

  if (APP_CONFIG.allowedDocumentMimeTypes.includes(file.mimetype) || DOC_EXTS.includes(ext)) {
    return { ok: true, kind: 'document' };
  }

  return {
    ok: false,
    error: `Unsupported MIME type "${file.mimetype}" for "${file.originalname}".`,
  };
}

function normalizeImageMime(file: Express.Multer.File): string {
  const ext = path.extname(file.originalname).toLowerCase();
  if (APP_CONFIG.allowedImageMimeTypes.includes(file.mimetype)) return file.mimetype;
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  return 'image/jpeg';
}

function normalizeAudioMime(file: Express.Multer.File): string {
  const ext = path.extname(file.originalname).toLowerCase();
  if (ext === '.mp3') return 'audio/mp3';
  if (ext === '.wav') return 'audio/wav';
  if (ext === '.m4a') return 'audio/mp4';
  if (ext === '.ogg') return 'audio/ogg';
  if (ext === '.webm') return 'audio/webm';
  return file.mimetype.split(';')[0].trim() || 'audio/webm';
}

export async function processUploadedFile(
  file: Express.Multer.File,
  kind: SourceType
): Promise<ProcessedUploadResult> {
  const safeName = path.basename(file.originalname).slice(0, 140);
  const ext = path.extname(safeName).toLowerCase();

  // Audio upload transcription via Gemini Speech-to-Text
  if (kind === 'audio' || AUDIO_EXTS.includes(ext)) {
    const audioMime = normalizeAudioMime(file);
    const base64 = file.buffer.toString('base64');
    const transcript = await transcribeAudioBase64(base64, audioMime);
    return {
      type: 'audio',
      title: safeName,
      mimeType: audioMime,
      sizeBytes: file.size,
      originalText: transcript,
      extractedSummary: `Audio transcript (${transcript.length.toLocaleString()} characters)`,
      languageDetected: 'Auto',
    };
  }

  // Plain text / Markdown
  if (ext === '.txt' || ext === '.md') {
    const text = file.buffer.toString('utf8').trim();
    if (!text) {
      throw new Error(`"${safeName}" does not contain readable text.`);
    }
    return {
      type: 'document',
      title: safeName,
      mimeType: 'text/plain',
      sizeBytes: file.size,
      originalText: text,
      extractedSummary: `Text document (${text.length.toLocaleString()} characters)`,
      languageDetected: 'Auto',
    };
  }

  // DOCX via mammoth
  if (ext === '.docx') {
    const result = await mammoth.extractRawText({ buffer: file.buffer });
    const text = result.value.trim();
    if (!text) {
      throw new Error(`No readable text could be extracted from "${safeName}".`);
    }
    return {
      type: 'document',
      title: safeName,
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      sizeBytes: file.size,
      originalText: text,
      extractedSummary: `DOCX document (${text.length.toLocaleString()} characters extracted)`,
      languageDetected: 'Auto',
    };
  }

  // PDF — native multimodal extraction + OCR via Gemini Interactions API
  if (ext === '.pdf') {
    const base64 = file.buffer.toString('base64');
    const blocks: ContentBlock[] = [
      { type: 'document', mime_type: 'application/pdf', data: base64 },
      {
        type: 'text',
        text: 'Extract all readable text, key requirements, headings, bullet points, numbers, budgets, timelines, and visual notes from this PDF verbatim. Preserve English, Hindi, or Hinglish text accurately. Output plain structured text only, no commentary.',
      },
    ];
    const extractedText = await generateText({
      systemInstruction:
        'You are an accurate document and OCR extraction engine. Transcribe text faithfully without inventing or assuming details not present in the document.',
      input: blocks,
      thinkingLevel: 'low',
    });

    return {
      type: 'document',
      title: safeName,
      mimeType: 'application/pdf',
      sizeBytes: file.size,
      originalText: extractedText,
      extractedSummary: `PDF extracted (${extractedText.length.toLocaleString()} characters)`,
      languageDetected: 'Auto',
      binaryBase64: base64,
    };
  }

  // Image (screenshot, sketch, wireframe, diagram, reference design) — OCR + vision description
  const imageMime = normalizeImageMime(file);
  const base64 = file.buffer.toString('base64');
  const blocks: ContentBlock[] = [
    { type: 'image', mime_type: imageMime, data: base64 },
    {
      type: 'text',
      text: 'Analyze this project reference image (screenshot, sketch, wireframe, whiteboard, diagram, or design). First transcribe any visible text verbatim (OCR), including English, Hindi, or Hinglish text. Then concisely describe the layout, UI elements, user flows, visual style, features, and any constraints clearly shown. Clearly separate "Visible Text" and "Visual Observations". Do not invent unshown features.',
    },
  ];
  const extractedText = await generateText({
    systemInstruction:
      'You are a careful multimodal vision and OCR analyst for project requirements. Be factual, verbatim on visible text, and concise.',
    input: blocks,
    thinkingLevel: 'low',
  });

  // Only embed compact inline thumbnail previews (<= 2.5 MB raw) for clean UI attachment previews
  const previewDataUrl =
    file.size <= 2.5 * 1024 * 1024 ? `data:${imageMime};base64,${base64}` : undefined;

  return {
    type: kind,
    title: safeName,
    mimeType: imageMime,
    sizeBytes: file.size,
    originalText: extractedText,
    extractedSummary: 'Image analyzed (OCR & visual observations)',
    languageDetected: 'Auto',
    binaryBase64: base64,
    previewDataUrl,
  };
}

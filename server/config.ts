import path from 'path';

export const APP_CONFIG = {
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  // Server-only provider configuration — never exposed to client bundles
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  geminiTranscribeModel: process.env.GEMINI_TRANSCRIBE_MODEL || 'gemini-3.5-transcribe',
  dataDir: path.resolve(process.cwd(), 'data'),
  dbPath: path.resolve(process.cwd(), 'data', 'briefready.sqlite'),
  maxUploadBytes: 12 * 1024 * 1024, // 12 MB per file
  maxFilesPerUpload: 5,
  allowedDocumentMimeTypes: [
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain',
    'text/markdown',
  ],
  allowedImageMimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
  allowedAudioMimeTypes: [
    'audio/webm',
    'audio/ogg',
    'audio/mp4',
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/x-m4a',
  ],
  allowedExtensions: [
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
  ],
};

export function hasGeminiApiKey(): boolean {
  const key = process.env.GEMINI_API_KEY;
  return Boolean(key && key.trim().length > 0 && key !== 'MY_GEMINI_API_KEY');
}

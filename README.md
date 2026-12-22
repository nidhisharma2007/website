# BriefReady — The Adaptive Requirement Compiler

BriefReady is a multimodal, context-aware conversational AI workspace that converts vague, incomplete, or unstructured project requests (in English, Hindi, or Hinglish) into organized, traceable, and editable project briefs.

## Features

- **Chat History Sidebar** — Create independent conversations (`New Chat`), auto-generate titles from initial messages, search, group into **Recent** and **Older**, rename inline, delete, and reopen full saved state from SQLite.
- **Request Tab** — Multi-turn conversational intake accepting text, voice recording, audio uploads (`MP3`, `WAV`, `M4A`, `OGG`, `WEBM`), documents (`PDF`, `DOCX`, `TXT`, `MD`), and reference images (`PNG`, `JPG`, `WEBP`, `GIF`) with previews, validation, and **Analyse Project**.
- **Review Tab** — Project overview, objectives, adaptive professional perspectives (always including Business Analyst), cross-context connections, **Attention Required** alerts, natural-language requirements (**Confirmed**, **Unclear**, **Missing**, **Excluded**) with verbatim source evidence highlighting, and an interactive **Cytoscape.js** relationship map.
- **Clarify Tab** — Prioritized clarification questions with **More Questions**, **Simplify**, **Remove**, custom questions, multimodal responses (text, voice, audio, documents, images), and human-in-the-loop **Proposed Updates** with before/after comparison and Accept/Reject approval.
- **Final Brief Tab** — Starts with a guided suggested-prompt screen, then compiles an editable, contextual project brief (up to 13 relevant sections) with per-section **Refresh**, inline **Edit**, deliverables checklist, copy actions, and real **DOCX** and **PDF** export.
- **On-Demand Project Assistant** — Floating button hidden by default across all four tabs that opens a context-aware multimodal assistant supporting English, Hindi, Hinglish, voice/audio/file input, and optional read-aloud playback.

## Architecture

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Cytoscape.js
- **Backend:** Express (`server.ts`), TypeScript, SQLite (`sql.js` persisted to `data/briefready.sqlite`)
- **AI Layer:** Server-side `@google/genai` Interactions API with Zod structured output validation (`server/services/llmService.ts`, `server/services/validationService.ts`)
- **Multimodal Processing:** Native multimodal PDF/image extraction and OCR, `mammoth` for DOCX, `gemini-3.5-transcribe` for voice/audio
- **Document Exports:** `docx` (Word) and `pdfkit` (PDF)

## Environment Configuration

Copy `.env.example` to `.env` for local development and set secrets via your hosting platform's secret manager in deployment:

```env
GEMINI_API_KEY="MY_GEMINI_API_KEY"
GEMINI_MODEL="gemini-helium"
GEMINI_TRANSCRIBE_MODEL="gemini-3.5-transcribe"
APP_URL="MY_APP_URL"
```

API keys remain strictly on the backend and are never exposed to the browser or committed to Git.

## Commands

```bash
npm install
npm run dev     # Starts Express + Vite dev server on port 3000
npm run lint    # TypeScript verification
npm run build   # Builds frontend and server bundles
npm start       # Runs production server
```

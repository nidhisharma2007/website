import fs from 'fs';
import path from 'path';
import initSqlJs, { type Database } from 'sql.js';
import { APP_CONFIG } from './config.js';
import type {
  ProjectState,
  ProjectSummaryMeta,
  ProjectSummaryRow,
  ChatMessage,
} from '../shared/types.js';

let dbInstance: Database | null = null;
let initPromise: Promise<Database> | null = null;

function persistDatabase(db: Database): void {
  fs.mkdirSync(APP_CONFIG.dataDir, { recursive: true });
  const data = db.export();
  const tempPath = `${APP_CONFIG.dbPath}.tmp`;
  fs.writeFileSync(tempPath, Buffer.from(data));
  fs.renameSync(tempPath, APP_CONFIG.dbPath);
}

async function getDb(): Promise<Database> {
  if (dbInstance) return dbInstance;
  if (!initPromise) {
    initPromise = (async () => {
      const SQL = await initSqlJs({
        locateFile: (file) => path.resolve(process.cwd(), 'node_modules/sql.js/dist', file),
      });
      fs.mkdirSync(APP_CONFIG.dataDir, { recursive: true });

      let db: Database;
      if (fs.existsSync(APP_CONFIG.dbPath)) {
        const buffer = fs.readFileSync(APP_CONFIG.dbPath);
        db = new SQL.Database(buffer);
      } else {
        db = new SQL.Database();
      }

      db.run(`
        CREATE TABLE IF NOT EXISTS projects (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          field TEXT NOT NULL DEFAULT '',
          state_json TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
      db.run(`
        CREATE TABLE IF NOT EXISTS source_blobs (
          source_id TEXT PRIMARY KEY,
          project_id TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          data_base64 TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
      `);
      db.run(`
        CREATE TABLE IF NOT EXISTS ai_settings (
          id TEXT PRIMARY KEY,
          provider_id TEXT NOT NULL,
          model TEXT NOT NULL,
          base_url TEXT NOT NULL DEFAULT '',
          encrypted_api_key TEXT,
          key_iv TEXT,
          key_tag TEXT,
          masked_key TEXT,
          last_test_status TEXT NOT NULL DEFAULT 'untested',
          last_test_message TEXT,
          last_tested_at TEXT,
          verification_json TEXT,
          updated_at TEXT NOT NULL
        );
      `);
      try {
        db.run('ALTER TABLE ai_settings ADD COLUMN verification_json TEXT;');
      } catch {
        // Column already exists on upgraded databases
      }
      persistDatabase(db);
      dbInstance = db;
      return db;
    })();
  }
  return initPromise;
}

export function createEmptyProjectState(id: string): ProjectState {
  const now = new Date().toISOString();
  const meta: ProjectSummaryMeta = {
    title: 'New Chat',
    titleManuallyRenamed: false,
    summary: '',
    understoodNarrative: '',
    projectComponents: [],
    field: '',
    projectNature: '',
    objectives: [],
    languageProfile: 'English',
    roles: [],
    crossContextInsights: [],
    attentionItems: [],
    duplicatesConsolidatedNote: '',
    lastAnalyzedAt: null,
  };

  const requestWelcome: ChatMessage = {
    id: `msg_${Date.now()}_req_${Math.random().toString(36).slice(2, 6)}`,
    projectId: id,
    role: 'assistant',
    channel: 'request',
    content:
      "Welcome to BriefReady. Tell me about your project, even if your idea is incomplete. You can describe it, speak to me, upload documents or share images. I'll help you understand and organise everything.",
    activeTab: 'request',
    createdAt: now,
  };

  const assistantWelcome: ChatMessage = {
    id: `msg_${Date.now()}_ast_${Math.random().toString(36).slice(2, 6)}`,
    projectId: id,
    role: 'assistant',
    channel: 'assistant',
    content:
      'I can explain the current stage, clarify why an item is marked the way it is, suggest edits, or help polish a Final Brief section. What would you like help with?',
    activeTab: 'request',
    createdAt: now,
  };

  return {
    id,
    meta,
    sources: [],
    requirements: [],
    relationships: [],
    questions: [],
    proposedChanges: [],
    brief: null,
    messages: [assistantWelcome],
    requestMessages: [requestWelcome],
    createdAt: now,
    updatedAt: now,
  };
}

function hydrateLegacyState(state: ProjectState): ProjectState {
  const meta = {
    ...state.meta,
    understoodNarrative: state.meta.understoodNarrative || '',
    projectComponents: Array.isArray(state.meta.projectComponents) ? state.meta.projectComponents : [],
    attentionItems: Array.isArray(state.meta.attentionItems) ? state.meta.attentionItems : [],
  };

  if (!state.requestMessages || state.requestMessages.length === 0) {
    return {
      ...state,
      meta,
      requestMessages: [
        {
          id: `msg_init_${state.id}`,
          projectId: state.id,
          role: 'assistant',
          channel: 'request',
          content:
            "Welcome to BriefReady. Tell me about your project, even if your idea is incomplete. You can describe it, speak to me, upload documents or share images. I'll help you understand and organise everything.",
          activeTab: 'request',
          createdAt: state.createdAt,
        },
      ],
    };
  }
  return {
    ...state,
    meta,
  };
}

export async function listProjects(): Promise<ProjectSummaryRow[]> {
  const db = await getDb();
  const stmt = db.prepare(
    'SELECT id, title, field, state_json, created_at, updated_at FROM projects ORDER BY updated_at DESC'
  );
  const rows: ProjectSummaryRow[] = [];
  while (stmt.step()) {
    const row = stmt.getAsObject() as {
      id: string;
      title: string;
      field: string;
      state_json: string;
      created_at: string;
      updated_at: string;
    };
    try {
      const state = JSON.parse(row.state_json) as ProjectState;
      rows.push({
        id: row.id,
        title: state.meta.title || row.title || 'New Chat',
        field: state.meta.field || row.field || '',
        requirementCount: state.requirements.length,
        confirmedCount: state.requirements.filter((r) => r.status === 'Confirmed').length,
        openQuestionCount: state.questions.filter((q) => q.status === 'Open').length,
        pendingChangeCount: state.proposedChanges.filter((c) => c.status === 'Pending').length,
        hasBrief: Boolean(state.brief),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      });
    } catch {
      rows.push({
        id: row.id,
        title: row.title || 'New Chat',
        field: row.field || '',
        requirementCount: 0,
        confirmedCount: 0,
        openQuestionCount: 0,
        pendingChangeCount: 0,
        hasBrief: false,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      });
    }
  }
  stmt.free();
  return rows;
}

export async function getProject(projectId: string): Promise<ProjectState | null> {
  const db = await getDb();
  const stmt = db.prepare('SELECT state_json FROM projects WHERE id = ?');
  stmt.bind([projectId]);
  let result: ProjectState | null = null;
  if (stmt.step()) {
    const row = stmt.getAsObject() as { state_json: string };
    result = hydrateLegacyState(JSON.parse(row.state_json) as ProjectState);
  }
  stmt.free();
  return result;
}

export async function saveProject(state: ProjectState): Promise<ProjectState> {
  const db = await getDb();
  const updated: ProjectState = {
    ...state,
    updatedAt: new Date().toISOString(),
  };
  const stmt = db.prepare(`
    INSERT INTO projects (id, title, field, state_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      field = excluded.field,
      state_json = excluded.state_json,
      updated_at = excluded.updated_at
  `);
  stmt.run([
    updated.id,
    updated.meta.title || 'New Chat',
    updated.meta.field || '',
    JSON.stringify(updated),
    updated.createdAt,
    updated.updatedAt,
  ]);
  stmt.free();
  persistDatabase(db);
  return updated;
}

export async function deleteProject(projectId: string): Promise<boolean> {
  const db = await getDb();
  const delBlobs = db.prepare('DELETE FROM source_blobs WHERE project_id = ?');
  delBlobs.run([projectId]);
  delBlobs.free();

  const delProj = db.prepare('DELETE FROM projects WHERE id = ?');
  delProj.run([projectId]);
  delProj.free();

  const changed = db.getRowsModified() > 0;
  persistDatabase(db);
  return changed;
}

export async function saveSourceBlob(
  sourceId: string,
  projectId: string,
  mimeType: string,
  dataBase64: string
): Promise<void> {
  const db = await getDb();
  const stmt = db.prepare(`
    INSERT INTO source_blobs (source_id, project_id, mime_type, data_base64, created_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(source_id) DO UPDATE SET
      mime_type = excluded.mime_type,
      data_base64 = excluded.data_base64
  `);
  stmt.run([sourceId, projectId, mimeType, dataBase64, new Date().toISOString()]);
  stmt.free();
  persistDatabase(db);
}

export async function getSourceBlobsForProject(
  projectId: string
): Promise<Array<{ sourceId: string; mimeType: string; dataBase64: string }>> {
  const db = await getDb();
  const stmt = db.prepare(
    'SELECT source_id, mime_type, data_base64 FROM source_blobs WHERE project_id = ?'
  );
  stmt.bind([projectId]);
  const rows: Array<{ sourceId: string; mimeType: string; dataBase64: string }> = [];
  while (stmt.step()) {
    const row = stmt.getAsObject() as {
      source_id: string;
      mime_type: string;
      data_base64: string;
    };
    rows.push({
      sourceId: row.source_id,
      mimeType: row.mime_type,
      dataBase64: row.data_base64,
    });
  }
  stmt.free();
  return rows;
}

export async function deleteSourceBlob(sourceId: string): Promise<void> {
  const db = await getDb();
  const stmt = db.prepare('DELETE FROM source_blobs WHERE source_id = ?');
  stmt.run([sourceId]);
  stmt.free();
  persistDatabase(db);
}

export interface StoredAiSettingsRow {
  id: string;
  providerId: string;
  model: string;
  baseUrl: string;
  encryptedApiKey: string | null;
  keyIv: string | null;
  keyTag: string | null;
  maskedKey: string | null;
  lastTestStatus: 'untested' | 'ok' | 'error';
  lastTestMessage: string | null;
  lastTestedAt: string | null;
  verificationJson: string | null;
  updatedAt: string;
}

const DEFAULT_SETTINGS_ID = 'workspace_default';

export async function getStoredAiSettings(scopeId = DEFAULT_SETTINGS_ID): Promise<StoredAiSettingsRow | null> {
  const db = await getDb();
  const stmt = db.prepare(
    `SELECT id, provider_id, model, base_url, encrypted_api_key, key_iv, key_tag, masked_key,
            last_test_status, last_test_message, last_tested_at, verification_json, updated_at
     FROM ai_settings WHERE id = ?`
  );
  stmt.bind([scopeId]);
  let row: StoredAiSettingsRow | null = null;
  if (stmt.step()) {
    const raw = stmt.getAsObject() as Record<string, string | null>;
    row = {
      id: raw.id || scopeId,
      providerId: raw.provider_id || 'gemini',
      model: raw.model || '',
      baseUrl: raw.base_url || '',
      encryptedApiKey: raw.encrypted_api_key ?? null,
      keyIv: raw.key_iv ?? null,
      keyTag: raw.key_tag ?? null,
      maskedKey: raw.masked_key ?? null,
      lastTestStatus:
        raw.last_test_status === 'ok' || raw.last_test_status === 'error'
          ? raw.last_test_status
          : 'untested',
      lastTestMessage: raw.last_test_message ?? null,
      lastTestedAt: raw.last_tested_at ?? null,
      verificationJson: raw.verification_json ?? null,
      updatedAt: raw.updated_at || new Date().toISOString(),
    };
  }
  stmt.free();
  return row;
}

export async function saveStoredAiSettings(
  input: {
    providerId: string;
    model: string;
    baseUrl: string;
    encryptedApiKey: string | null;
    keyIv: string | null;
    keyTag: string | null;
    maskedKey: string | null;
    lastTestStatus?: 'untested' | 'ok' | 'error';
    lastTestMessage?: string | null;
    lastTestedAt?: string | null;
    verificationJson?: string | null;
  },
  scopeId = DEFAULT_SETTINGS_ID
): Promise<void> {
  const db = await getDb();
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO ai_settings (
      id, provider_id, model, base_url, encrypted_api_key, key_iv, key_tag, masked_key,
      last_test_status, last_test_message, last_tested_at, verification_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      provider_id = excluded.provider_id,
      model = excluded.model,
      base_url = excluded.base_url,
      encrypted_api_key = excluded.encrypted_api_key,
      key_iv = excluded.key_iv,
      key_tag = excluded.key_tag,
      masked_key = excluded.masked_key,
      last_test_status = excluded.last_test_status,
      last_test_message = excluded.last_test_message,
      last_tested_at = excluded.last_tested_at,
      verification_json = excluded.verification_json,
      updated_at = excluded.updated_at
  `);
  stmt.run([
    scopeId,
    input.providerId,
    input.model,
    input.baseUrl,
    input.encryptedApiKey,
    input.keyIv,
    input.keyTag,
    input.maskedKey,
    input.lastTestStatus ?? 'untested',
    input.lastTestMessage ?? null,
    input.lastTestedAt ?? null,
    input.verificationJson ?? null,
    now,
  ]);
  stmt.free();
  persistDatabase(db);
}

export async function clearStoredAiKey(scopeId = DEFAULT_SETTINGS_ID): Promise<void> {
  const db = await getDb();
  const stmt = db.prepare(`
    UPDATE ai_settings
    SET encrypted_api_key = NULL,
        key_iv = NULL,
        key_tag = NULL,
        masked_key = NULL,
        model = '',
        last_test_status = 'untested',
        last_test_message = NULL,
        last_tested_at = NULL,
        verification_json = NULL,
        updated_at = ?
    WHERE id = ?
  `);
  stmt.run([new Date().toISOString(), scopeId]);
  stmt.free();
  persistDatabase(db);
}

export async function updateAiSettingsTestResult(
  status: 'ok' | 'error',
  message: string,
  testedAt: string,
  verificationJson?: string | null,
  scopeId = DEFAULT_SETTINGS_ID
): Promise<void> {
  const db = await getDb();
  const stmt = db.prepare(
    verificationJson !== undefined
      ? `UPDATE ai_settings
         SET last_test_status = ?,
             last_test_message = ?,
             last_tested_at = ?,
             verification_json = ?,
             updated_at = ?
         WHERE id = ?`
      : `UPDATE ai_settings
         SET last_test_status = ?,
             last_test_message = ?,
             last_tested_at = ?,
             updated_at = ?
         WHERE id = ?`
  );
  if (verificationJson !== undefined) {
    stmt.run([status, message, testedAt, verificationJson, testedAt, scopeId]);
  } else {
    stmt.run([status, message, testedAt, testedAt, scopeId]);
  }
  stmt.free();
  persistDatabase(db);
}

export async function updateAiVerificationJson(
  verificationJson: string,
  scopeId = DEFAULT_SETTINGS_ID
): Promise<void> {
  const db = await getDb();
  const stmt = db.prepare(`
    UPDATE ai_settings
    SET verification_json = ?,
        updated_at = ?
    WHERE id = ?
  `);
  stmt.run([verificationJson, new Date().toISOString(), scopeId]);
  stmt.free();
  persistDatabase(db);
}


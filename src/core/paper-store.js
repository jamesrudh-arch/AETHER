import { appendFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { applyPaperEvent, PAPER_ENGINE_SCHEMA, validatePaperEvent, validatePaperState } from './paper-engine.js';

export const PAPER_STORE_SCHEMA = 'aether.paper-engine.file-store';
export const PAPER_STORE_SCHEMA_VERSION = 1;

function clone(value) { return JSON.parse(JSON.stringify(value)); }
function encode(value) { return `${JSON.stringify(value)}\n`; }

export class PaperStoreError extends Error {
  constructor(message, code = 'PAPER_STORE_ERROR') { super(message); this.name = 'PaperStoreError'; this.code = code; }
}

function assertState(state) {
  const validation = validatePaperState(state);
  if (!validation.valid) throw new PaperStoreError(`state is invalid: ${validation.errors.join('; ')}`, 'PAPER_STORE_STATE_INVALID');
}

function assertEvent(event) {
  const validation = validatePaperEvent(event);
  if (!validation.valid) throw new PaperStoreError(`event is invalid: ${validation.errors.join('; ')}`, 'PAPER_STORE_EVENT_INVALID');
}

export function createFilePaperStore({
  directory,
  fsImpl = { appendFile, mkdir, readFile, rename, writeFile },
  pathImpl = { join },
  now = () => Date.now()
} = {}) {
  if (typeof directory !== 'string' || directory.length < 1) throw new PaperStoreError('directory is required', 'PAPER_STORE_DIRECTORY_REQUIRED');
  const statePath = pathImpl.join(directory, 'state.json');
  const journalPath = pathImpl.join(directory, 'events.ndjson');
  const temporaryStatePath = pathImpl.join(directory, 'state.json.tmp');
  let initialized = false;

  async function ensureDirectory() {
    if (!initialized) {
      await fsImpl.mkdir(directory, { recursive: true });
      initialized = true;
    }
  }

  async function readJson(path, missingValue = null) {
    try {
      return JSON.parse(await fsImpl.readFile(path, 'utf8'));
    } catch (error) {
      if (error?.code === 'ENOENT') return missingValue;
      if (error instanceof SyntaxError) throw new PaperStoreError(`invalid JSON in ${path}`, 'PAPER_STORE_JSON_INVALID');
      throw new PaperStoreError(`cannot read ${path}`, 'PAPER_STORE_READ_FAILED');
    }
  }

  async function readJournal() {
    let text;
    try {
      text = await fsImpl.readFile(journalPath, 'utf8');
    } catch (error) {
      if (error?.code === 'ENOENT') return { events: [], truncated: false };
      throw new PaperStoreError('cannot read paper event journal', 'PAPER_STORE_JOURNAL_READ_FAILED');
    }
    if (text.length === 0) return { events: [], truncated: false };
    const lines = text.split('\n');
    const hasTrailingNewline = lines.at(-1) === '';
    if (hasTrailingNewline) lines.pop();
    const events = [];
    let truncated = false;
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      if (!line.trim()) continue;
      try {
        const event = JSON.parse(line);
        assertEvent(event);
        events.push(event);
      } catch (error) {
        if (error instanceof PaperStoreError) throw error;
        const isLastLine = index === lines.length - 1;
        if (isLastLine && !hasTrailingNewline) {
          truncated = true;
          break;
        }
        throw new PaperStoreError('paper event journal contains malformed JSON', 'PAPER_STORE_JOURNAL_INVALID');
      }
    }
    return { events, truncated };
  }

  async function writeAtomic(state) {
    assertState(state);
    await ensureDirectory();
    const envelope = {
      schema: PAPER_STORE_SCHEMA,
      schemaVersion: PAPER_STORE_SCHEMA_VERSION,
      engineSchema: PAPER_ENGINE_SCHEMA,
      state: clone(state)
    };
    try {
      await fsImpl.writeFile(temporaryStatePath, `${JSON.stringify(envelope)}\n`, 'utf8');
      await fsImpl.rename(temporaryStatePath, statePath);
    } catch (error) {
      throw new PaperStoreError('atomic paper state write failed; prior state was retained where the filesystem guarantees rename atomicity', 'PAPER_STORE_ATOMIC_WRITE_FAILED');
    }
  }

  return {
    paths() { return { directory, statePath, journalPath }; },
    async load() {
      await ensureDirectory();
      const envelope = await readJson(statePath);
      if (envelope === null) return null;
      if (envelope.schema !== PAPER_STORE_SCHEMA || envelope.schemaVersion !== PAPER_STORE_SCHEMA_VERSION || envelope.engineSchema !== PAPER_ENGINE_SCHEMA) throw new PaperStoreError('paper state envelope schema is unsupported', 'PAPER_STORE_SCHEMA_UNSUPPORTED');
      assertState(envelope.state);
      const journal = await readJournal();
      let state = clone(envelope.state);
      let replayed = 0;
      for (const event of journal.events) {
        const applied = applyPaperEvent(state, event, { now });
        if (!applied.result.duplicate) {
          state = applied.state;
          replayed += 1;
        }
      }
      if (journal.truncated) {
        state.recovery.cleanShutdown = false;
        state.recovery.pendingEventIds = [...new Set([...(state.recovery.pendingEventIds || []), 'journal:truncated-tail'])];
        state.status = 'recovery-required';
      }
      return { ...clone(state), recovery: { ...clone(state.recovery), lastLoadReplayedEvents: replayed, journalTailTruncated: journal.truncated } };
    },
    async append(event, state) {
      assertEvent(event);
      assertState(state);
      await ensureDirectory();
      try {
        await fsImpl.appendFile(journalPath, encode(event), 'utf8');
      } catch (error) {
        throw new PaperStoreError('paper event append failed; state checkpoint was not advanced', 'PAPER_STORE_APPEND_FAILED');
      }
      await writeAtomic(state);
    },
    async checkpoint(state) { await writeAtomic(state); }
  };
}

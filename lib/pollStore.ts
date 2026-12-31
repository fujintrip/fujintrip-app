// Server-only store for group polls (Dec 9, 2026 — learning #1).
//
// Same storage contract as lib/orders.ts: Managed Postgres when
// DATABASE_URL is set (polls table created IF NOT EXISTS), otherwise
// a clearly-labeled JSON file store under data/ (FUJIN_POLLS_DIR
// overrides, for tests). The store kind is reported by the API, so
// the fallback is never silent.
//
// HONEST LIMIT: the file store lives on the App Platform container
// filesystem, which is EPHEMERAL — a redeploy wipes data/, and polls
// made against the file store do not survive it. Postgres is the
// durable home; DATABASE_URL is bound in production, so live polls
// land there. Persistence is never faked: if a poll cannot be saved,
// the caller gets an error, not a success.
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { DATA_DIR, readJsonFile, writeJsonFile } from './serverStore';
import { isPollShape, type Poll, type PollInput } from './poll';
import { connectionConfig } from './db';

export type PollStoreKind = 'postgres' | 'file';

type PollStore = {
  kind: PollStoreKind;
  create: (input: PollInput) => Promise<Poll>;
  get: (id: string) => Promise<Poll | null>;
  vote: (id: string, voterToken: string, optionIndex: number) => Promise<Poll | null>;
};

export function newPollId(): string {
  // Short, URL-safe id for /poll/<id>. Collision-checked on create.
  return randomBytes(6).toString('base64url');
}

const POLLS_TABLE_SQL = `CREATE TABLE IF NOT EXISTS polls (
  id TEXT PRIMARY KEY,
  question TEXT NOT NULL,
  context TEXT NOT NULL DEFAULT '',
  options JSONB NOT NULL,
  votes JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
)`;

// ---------------------------------------------------------------------------
// File store — dev + tests, and the honest fallback
// ---------------------------------------------------------------------------

type PollsDoc = { polls: Record<string, Poll> };

function pollsFile(): string {
  const dir = process.env.FUJIN_POLLS_DIR?.trim();
  return dir ? path.join(dir, 'polls.json') : path.join(DATA_DIR, 'polls.json');
}

function fileStore(): PollStore {
  return {
    kind: 'file',
    async create(input) {
      const file = pollsFile();
      const doc = await readJsonFile<PollsDoc>(file, { polls: {} });
      let id = newPollId();
      while (doc.polls[id]) id = newPollId();
      const poll: Poll = { id, ...input, votes: {}, createdAt: new Date().toISOString() };
      doc.polls[id] = poll;
      await writeJsonFile(file, doc);
      return poll;
    },
    async get(id) {
      const doc = await readJsonFile<PollsDoc>(pollsFile(), { polls: {} });
      const poll = doc.polls[id];
      return poll && isPollShape(poll) ? poll : null;
    },
    async vote(id, voterToken, optionIndex) {
      const file = pollsFile();
      const doc = await readJsonFile<PollsDoc>(file, { polls: {} });
      const poll = doc.polls[id];
      if (!poll || !isPollShape(poll)) return null;
      if (optionIndex < 0 || optionIndex >= poll.options.length) return null;
      poll.votes[voterToken] = optionIndex;
      await writeJsonFile(file, doc);
      return poll;
    },
  };
}

// ---------------------------------------------------------------------------
// Postgres store — the durable home when DATABASE_URL is bound
// ---------------------------------------------------------------------------

type PgPoolLike = {
  query: (text: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
  end: () => Promise<void>;
};

function rowToPoll(row: Record<string, unknown>): Poll | null {
  const poll = {
    id: row.id,
    question: row.question,
    context: row.context ?? '',
    options: row.options,
    votes: row.votes ?? {},
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at ?? ''),
  };
  return isPollShape(poll) ? poll : null;
}

async function postgresStore(connectionString: string): Promise<PollStore | null> {
  try {
    const mod = await import('pg');
    // Same SSL rules as lib/db: DigitalOcean's address carries
    // sslmode=require, which pg treats as a full certificate check and
    // which would override the ssl option here, so the connection
    // failed and polls quietly went to the file store (Dec 31, 2026).
    const pool: PgPoolLike = new mod.Pool(connectionConfig(connectionString));
    await pool.query(POLLS_TABLE_SQL);
    await pool.query('SELECT 1');
    const get = async (id: string): Promise<Poll | null> => {
      const res = await pool.query('SELECT * FROM polls WHERE id = $1', [id]);
      return res.rows.length ? rowToPoll(res.rows[0]) : null;
    };
    return {
      kind: 'postgres',
      async create(input) {
        for (let attempt = 0; attempt < 5; attempt++) {
          const id = newPollId();
          try {
            const res = await pool.query(
              `INSERT INTO polls (id, question, context, options, votes)
               VALUES ($1, $2, $3, $4, '{}'::jsonb) RETURNING *`,
              [id, input.question, input.context, JSON.stringify(input.options)]
            );
            const poll = rowToPoll(res.rows[0]);
            if (poll) return poll;
          } catch (err) {
            // Unique-violation = id collision; retry with a fresh id.
            if ((err as { code?: string })?.code !== '23505') throw err;
          }
        }
        throw new Error('could not allocate a poll id');
      },
      get,
      async vote(id, voterToken, optionIndex) {
        // One vote per token, replaced on re-vote — a single atomic
        // jsonb merge, so concurrent votes cannot lose each other.
        const res = await pool.query(
          `UPDATE polls SET votes = votes || $2::jsonb
           WHERE id = $1 AND $3 >= 0 AND $3 < jsonb_array_length(options)
           RETURNING *`,
          [id, JSON.stringify({ [voterToken]: optionIndex }), optionIndex]
        );
        return res.rows.length ? rowToPoll(res.rows[0]) : null;
      },
    };
  } catch (err) {
    // Postgres unreachable or misconfigured — log server-side and let
    // the caller fall back to the file store. Never pretend the
    // Postgres write happened.
    console.error('[polls] Postgres unavailable, falling back to file store:', err instanceof Error ? err.message : 'unknown error');
    return null;
  }
}

// The store decision is cached per environment (DATABASE_URL /
// FUJIN_POLLS_DIR), so tests can point at a temp dir and get a fresh
// store without a reset hook — same pattern as lib/orders.ts.
const storeCache = new Map<string, Promise<PollStore>>();

export function getPollStore(): Promise<PollStore> {
  const databaseUrl = process.env.DATABASE_URL?.trim() || '';
  const dir = process.env.FUJIN_POLLS_DIR?.trim() || '';
  const cacheKey = `${databaseUrl}|${dir}`;
  const cached = storeCache.get(cacheKey);
  if (cached) return cached;
  const resolved: Promise<PollStore> = (async () => {
    if (databaseUrl) {
      const pgStore = await postgresStore(databaseUrl);
      if (pgStore) return pgStore;
    }
    return fileStore();
  })();
  storeCache.set(cacheKey, resolved);
  return resolved;
}

export async function pollStoreKind(): Promise<PollStoreKind> {
  return (await getPollStore()).kind;
}

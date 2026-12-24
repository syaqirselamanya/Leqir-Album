import { DurableObject } from 'cloudflare:workers';
import { CommerceStore, type CommerceStoreState } from '../server/commerceStore';
import { handleWorkerApiRequest, type WorkerRuntimeEnv } from './router';

interface FetcherBinding {
  fetch(input: Request | string, init?: RequestInit): Promise<Response>;
}

interface DurableObjectNamespaceBinding {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(request: Request): Promise<Response> };
}

export interface CloudflareWorkerEnv extends WorkerRuntimeEnv {
  ASSETS: FetcherBinding;
  LEQIR_COMMERCE_DO: DurableObjectNamespaceBinding;
}

interface SqlStorageLike {
  exec(query: string, ...bindings: unknown[]): { toArray(): Array<Record<string, unknown>> };
}

interface DurableObjectStateLike {
  storage: {
    sql: SqlStorageLike;
  };
}

/**
 * Strongly-consistent SQLite-backed Durable Object storing LEQIR ALBUM's commercial,
 * pricing, subscription, entitlement override, AI ledger, and audit log state.
 * Works natively on Cloudflare Workers Free Plan via `new_sqlite_classes`.
 */
export class LeqirCommerceDO extends DurableObject<CloudflareWorkerEnv> {
  private store: CommerceStore | null = null;
  private tableReady = false;

  private getSql(): SqlStorageLike {
    return (this.ctx as unknown as DurableObjectStateLike).storage.sql;
  }

  private ensureStoreLoaded(): CommerceStore {
    if (this.store) return this.store;

    const sql = this.getSql();
    if (!this.tableReady) {
      sql.exec(`
        CREATE TABLE IF NOT EXISTS commerce_state (
          id TEXT PRIMARY KEY,
          payload TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
      this.tableReady = true;
    }

    let initialState: Partial<CommerceStoreState> | null = null;
    try {
      const rows = sql
        .exec(`SELECT payload FROM commerce_state WHERE id = ?`, 'primary')
        .toArray();
      const raw = rows[0]?.payload;
      if (typeof raw === 'string' && raw.length > 0) {
        initialState = JSON.parse(raw) as Partial<CommerceStoreState>;
      }
    } catch (err) {
      console.warn('[LeqirCommerceDO] Starting fresh commercial state:', err);
    }

    const persistState = (state: CommerceStoreState) => {
      sql.exec(
        `INSERT OR REPLACE INTO commerce_state (id, payload, updated_at) VALUES (?, ?, ?)`,
        'primary',
        JSON.stringify(state),
        new Date().toISOString()
      );
    };

    const envOwnerEmails = (this.env.OWNER_EMAILS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const envOwnerUids = (this.env.OWNER_UIDS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    this.store = new CommerceStore(null, {
      initialState,
      onSave: persistState,
      envOwnerEmails,
      envOwnerUids,
    });

    if (!initialState) {
      persistState(this.store.exportState());
    }

    return this.store;
  }

  async fetch(request: Request): Promise<Response> {
    const store = this.ensureStoreLoaded();
    return handleWorkerApiRequest({
      request,
      store,
      env: this.env,
    });
  }
}

export default {
  async fetch(request: Request, env: CloudflareWorkerEnv): Promise<Response> {
    const url = new URL(request.url);

    // Route all /api/* traffic to our strongly-consistent SQLite Durable Object
    if (url.pathname.startsWith('/api/')) {
      const id = env.LEQIR_COMMERCE_DO.idFromName('primary');
      const stub = env.LEQIR_COMMERCE_DO.get(id);
      return stub.fetch(request);
    }

    // Serve Vite SPA frontend assets directly from Cloudflare's edge CDN
    return env.ASSETS.fetch(request);
  },
};

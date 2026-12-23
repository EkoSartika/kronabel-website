declare module "cloudflare:workers" {
  export interface SqlStorageCursor {
    toArray(): Array<Record<string, unknown>>;
    one(): Record<string, unknown> | null;
  }

  export interface SqlStorage {
    exec(query: string, ...bindings: unknown[]): SqlStorageCursor;
  }

  export interface DurableObjectStorage {
    sql: SqlStorage;
    setAlarm(scheduledTime: number | Date): Promise<void>;
    getAlarm(): Promise<number | null>;
    deleteAlarm(): Promise<void>;
  }

  export interface DurableObjectState {
    storage: DurableObjectStorage;
    blockConcurrencyWhile<T>(callback: () => Promise<T>): Promise<T>;
  }

  export class DurableObject<Env = unknown> {
    protected ctx: DurableObjectState;
    protected env: Env;
    constructor(ctx: DurableObjectState, env: Env);
  }
}

interface DurableObjectStubLike {
  fetch(input: string | Request, init?: RequestInit): Promise<Response>;
}

interface DurableObjectNamespaceLike {
  idFromName(name: string): unknown;
  get(id: unknown): DurableObjectStubLike;
}

interface CloudflareEnv {
  RATE_LIMITER?: DurableObjectNamespaceLike;
  RATE_LIMIT_SALT?: string;
  ADMIN_SETUP_SECRET?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  NEXTJS_ENV?: string;
  NEXT_PUBLIC_SUPABASE_URL?: string;
  NEXT_PUBLIC_SUPABASE_ANON_KEY?: string;
}

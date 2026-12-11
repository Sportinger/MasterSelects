import type { CloudMediaBucket } from './cloudMedia';
export interface AppD1Statement {
  bind(...values: unknown[]): AppD1Statement;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  first<T = Record<string, unknown>>(columnName?: string): Promise<T | null>;
  raw<T = unknown[]>(): Promise<T[]>;
  run(): Promise<unknown>;
}

export interface AppD1Database {
  batch<T = unknown>(statements: AppD1Statement[]): Promise<T[]>;
  exec(query: string): Promise<unknown>;
  prepare(query: string): AppD1Statement;
}

export interface AppKVNamespace {
  delete(key: string): Promise<void>;
  get<T = string>(key: string, options?: { type?: 'text' | 'json' | 'arrayBuffer' | 'stream' }): Promise<T | null>;
  list(options?: {
    prefix?: string;
    limit?: number;
    cursor?: string;
  }): Promise<{ keys: { name: string; expiration?: number; metadata?: unknown }[]; list_complete: boolean; cursor?: string }>;
  put(
    key: string,
    value: string | ArrayBuffer | ArrayBufferView | ReadableStream,
    options?: { expiration?: number; expirationTtl?: number; metadata?: unknown },
  ): Promise<void>;
}

export interface AppR2Bucket {
  delete(key: string): Promise<void>;
  get(key: string): Promise<unknown>;
  head(key: string): Promise<unknown>;
  put(key: string, value: unknown, options?: Record<string, unknown>): Promise<unknown>;
}

export type AppDurableObjectId = object;

export interface AppDurableObjectStub {
  fetch(input: Request | string, init?: RequestInit): Promise<Response>;
}

export interface AppDurableObjectNamespace {
  get(id: AppDurableObjectId): AppDurableObjectStub;
  idFromName(name: string): AppDurableObjectId;
}

export interface Env {
  /** Agent relay sessions (Durable Object `AgentRelay` in masterselects-collab-room). */
  AGENT_RELAY?: AppDurableObjectNamespace;
  /** 'on' opens the agent relay routes; anything else answers 'disabled'. */
  AGENT_RELAY_ENABLED?: string;
  /** Minutes without a call after which an agent key ends (default 15). */
  AGENT_RELAY_IDLE_MINUTES?: string;
  /** Hours after which an agent key ends at the latest (default 8). */
  AGENT_RELAY_MAX_HOURS?: string;
  ADMIN_PASSWORD_HASH?: string;
  ADMIN_PASSWORD_HASH_B64?: string;
  ADMIN_SESSION_SECRET?: string;
  AUTH_EMAIL_FROM?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  CLOUDFLARE_API_TOKEN?: string;
  CLOUDFLARE_D1_DATABASE_ID?: string;
  CLOUDFLARE_PAGES_PROJECT?: string;
  CLOUDFLARE_ZONE_ID?: string;
  /** `on`: members may move a shared project into the always reachable cloud room. */
  COLLAB_CLOUD_ROOMS?: string;
  /** Parts of working together that are on, see src/collab/features.ts. */
  COLLAB_FEATURES?: string;
  /** Enforcing the cloud storage deadlines (functions/lib/cloudEnforcement.ts): `lock,notify,delete,mail`, the same parts as the room worker has for this database. */
  CLOUD_ENFORCE?: string;
  /** Media of shared projects in the cloud (functions/lib/cloudMedia.ts): R2 bucket with EU jurisdiction. */
  COLLAB_MEDIA?: CloudMediaBucket;
  CLOUD_MEDIA_MAX_GB?: string;
  /** Secret: account ids that may use media in the cloud while it is tried out (functions/lib/cloudMedia.ts). */
  CLOUD_MEDIA_ACCOUNTS?: string;
  COLLAB_RELAY_USAGE?: AppDurableObjectNamespace;
  /** 'on' lets people share projects. Absent: the editor offers no sharing. */
  COLLAB_SHARING?: string;
  COLLAB_ROOM?: AppDurableObjectNamespace;
  CREDIT_CLAIM_NOTIFY_EMAIL?: string;
  DB: AppD1Database;
  DEEPGRAM_API_KEY?: string;
  ENVIRONMENT?: string;
  ELEVENLABS_API_KEY?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  KERNEL_AUTH_TOKEN?: string;
  KERNEL_ORIGIN?: string;
  KERNEL_REVIEW_ORIGIN?: string;
  KIEAI_API_KEY?: string;
  KIEAI_REVIEW_API_KEY?: string;
  KIEAI_GENERATION_RATE_LIMITER?: AppDurableObjectNamespace;
  KV: AppKVNamespace;
  MEDIA: AppR2Bucket;
  MASTERSELECTS_PUBLIC_URL?: string;
  MS_SOCIAL_AGENT_TOKEN?: string;
  MS_SOCIAL_BLUESKY_APP_PASSWORD?: string;
  MS_SOCIAL_FACEBOOK_PAGE_ACCESS_TOKEN?: string;
  MS_SOCIAL_INSTAGRAM_ACCESS_TOKEN?: string;
  MS_SOCIAL_LINKEDIN_ACCESS_TOKEN?: string;
  MS_SOCIAL_THREADS_ACCESS_TOKEN?: string;
  MS_SOCIAL_TIKTOK_ACCESS_TOKEN?: string;
  MS_SOCIAL_YOUTUBE_CLIENT_ID?: string;
  MS_SOCIAL_YOUTUBE_CLIENT_SECRET?: string;
  MS_SOCIAL_YOUTUBE_REFRESH_TOKEN?: string;
  OPENAI_API_KEY?: string;
  RESEND_API_KEY?: string;
  SESSION_SECRET?: string;
  STRIPE_PRICE_ID?: string;
  STRIPE_PRICE_ID_PRO?: string;
  STRIPE_PRICE_ID_STARTER?: string;
  STRIPE_PRICE_ID_STUDIO?: string;
  STRIPE_PRICE_PRO?: string;
  STRIPE_PRICE_STARTER?: string;
  STRIPE_PRICE_STUDIO?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  SUPPORT_NOTE_EMAIL?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_DEV_CHAT_ID?: string;
  TELEGRAM_DEV_USER_IDS?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  TWITCH_CLIENT_ID?: string;
  TWITCH_CLIENT_SECRET?: string;
  VISITOR_NOTIFY_SECRET?: string;
}

export interface AppUser {
  email: string;
  id: string;
  reviewer?: boolean;
}

export interface AppContextData {
  guestUser?: AppUser | null;
  requestId?: string;
  user?: AppUser | null;
}

export interface AppContext {
  data: AppContextData;
  env: Env;
  next(input?: Request | string, init?: RequestInit): Promise<Response>;
  params: Record<string, string>;
  request: Request;
  waitUntil(promise: Promise<unknown>): void;
}

export type AppRouteHandler = (context: AppContext) => Promise<Response> | Response;

import { DurableObject, type DurableObjectState } from "cloudflare:workers";
import {
  consumeRateLimitSql,
  ensureRateLimitSchema,
  getNextExpirationTimestamp,
  purgeExpiredRateLimits,
} from "./rate-limit-sqlite";

interface ConsumePayload {
  bucketKey?: unknown;
  limit?: unknown;
  windowMs?: unknown;
  now?: unknown;
}

/**
 * Cloudflare Durable Object berbasis SQLite untuk menjaga konsistensi global
 * penghitung rate limit lintas isolate Worker dan antar POP edge.
 */
export class RateLimiterDO extends DurableObject<CloudflareEnv> {
  constructor(ctx: DurableObjectState, env: CloudflareEnv) {
    super(ctx, env);
    void ctx.blockConcurrencyWhile(async () => {
      ensureRateLimitSchema(this.ctx.storage.sql);
    });
  }

  async fetch(request: Request): Promise<Response> {
    if (request.method !== "POST") {
      return Response.json({ error: "Method not allowed" }, { status: 405 });
    }

    let body: ConsumePayload;
    try {
      body = (await request.json()) as ConsumePayload;
    } catch {
      return Response.json({ error: "Invalid JSON payload" }, { status: 400 });
    }

    const bucketKey =
      typeof body.bucketKey === "string" ? body.bucketKey.trim() : "";
    const limit = typeof body.limit === "number" ? body.limit : NaN;
    const windowMs = typeof body.windowMs === "number" ? body.windowMs : NaN;
    const now =
      typeof body.now === "number" && Number.isFinite(body.now)
        ? body.now
        : Date.now();

    if (
      !bucketKey ||
      !Number.isFinite(limit) ||
      limit <= 0 ||
      !Number.isFinite(windowMs) ||
      windowMs <= 0
    ) {
      return Response.json(
        { error: "Invalid rate limit parameters" },
        { status: 400 }
      );
    }

    const decision = consumeRateLimitSql(
      this.ctx.storage.sql,
      bucketKey,
      limit,
      windowMs,
      now
    );

    const nextExpiry = getNextExpirationTimestamp(this.ctx.storage.sql);
    if (nextExpiry !== null) {
      const existingAlarm = await this.ctx.storage.getAlarm();
      if (existingAlarm === null || existingAlarm > nextExpiry) {
        await this.ctx.storage.setAlarm(nextExpiry);
      }
    }

    return Response.json(decision, { status: 200 });
  }

  async alarm(): Promise<void> {
    purgeExpiredRateLimits(this.ctx.storage.sql, Date.now());
    const nextExpiry = getNextExpirationTimestamp(this.ctx.storage.sql);
    if (nextExpiry !== null) {
      await this.ctx.storage.setAlarm(nextExpiry);
    } else {
      await this.ctx.storage.deleteAlarm();
    }
  }
}

import type { NextFunction, Request, RequestHandler, Response } from "express";
import { env } from "../config/env.ts";
import { getRedis } from "../lib/redis.ts";
import { AppError } from "./errorHandler.ts";

const SLIDING_WINDOW_SCRIPT = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local max = tonumber(ARGV[3])
local member = ARGV[4]

redis.call("ZREMRANGEBYSCORE", key, 0, now - window)
local count = redis.call("ZCARD", key)

if count >= max then
  local oldest = redis.call("ZRANGE", key, 0, 0, "WITHSCORES")
  local retryAfterMs = window
  if oldest[2] then
    retryAfterMs = math.max(0, (tonumber(oldest[2]) + window) - now)
  end
  return {0, count, retryAfterMs}
end

redis.call("ZADD", key, now, member)
redis.call("PEXPIRE", key, window)
return {1, count + 1, 0}
`;

const rateLimitKey = (identity: string) => `ratelimit:reservations:${identity}`;

const resolveIdentity = (req: Request): string => {
  const body = req.body as { userId?: unknown } | undefined;
  if (body && typeof body.userId === "string" && body.userId.length > 0) {
    return body.userId;
  }
  return req.ip ?? req.socket.remoteAddress ?? "anonymous";
};

export const reservationRateLimit: RequestHandler = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const redis = getRedis();
    const identity = resolveIdentity(req);
    const now = Date.now();
    const member = `${now}:${Math.random().toString(36).slice(2)}`;

    const result = (await redis.eval(SLIDING_WINDOW_SCRIPT, {
      keys: [rateLimitKey(identity)],
      arguments: [
        String(now),
        String(env.RATE_LIMIT_WINDOW_MS),
        String(env.RATE_LIMIT_MAX),
        member,
      ],
    })) as [number, number, number];

    const allowed = Number(result[0]) === 1;
    const retryAfterMs = Number(result[2] ?? 0);

    if (!allowed) {
      const retryAfterSec = Math.max(1, Math.ceil(retryAfterMs / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      throw AppError(429, "Too many requests");
    }

    next();
  } catch (err) {
    next(err);
  }
};

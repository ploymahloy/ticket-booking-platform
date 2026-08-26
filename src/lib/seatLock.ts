import { randomUUID } from "node:crypto";
import { env } from "../config/env.ts";
import { getRedis } from "./redis.ts";

const lockKey = (seatId: string) => `lock:seat:${seatId}`;

const RELEASE_SCRIPT = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
else
  return 0
end
`;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export type SeatLockHandle = {
  seatId: string;
  token: string;
};

export const acquireSeatLock = async (
  seatId: string,
  options?: { retries?: number; retryDelayMs?: number },
): Promise<SeatLockHandle | null> => {
  const redis = getRedis();
  const token = randomUUID();
  const key = lockKey(seatId);
  const retries = options?.retries ?? 5;
  const retryDelayMs = options?.retryDelayMs ?? 25;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const result = await redis.set(key, token, {
      NX: true,
      PX: env.SEAT_LOCK_TTL_MS,
    });

    if (result === "OK") {
      return { seatId, token };
    }

    if (attempt < retries) {
      await sleep(retryDelayMs);
    }
  }

  return null;
};

export const releaseSeatLock = async (handle: SeatLockHandle): Promise<void> => {
  const redis = getRedis();
  await redis.eval(RELEASE_SCRIPT, {
    keys: [lockKey(handle.seatId)],
    arguments: [handle.token],
  });
};

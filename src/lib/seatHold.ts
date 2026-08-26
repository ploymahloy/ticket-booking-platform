import { env } from "../config/env.ts";
import { getRedis } from "./redis.ts";

export const holdKey = (seatId: string) => `hold:seat:${seatId}`;

export type SeatHoldPayload = {
  orderId: string | null;
  userId: string | null;
};

const serialize = (payload: SeatHoldPayload): string => JSON.stringify(payload);

const deserialize = (raw: string | null): SeatHoldPayload | null => {
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as SeatHoldPayload;
    return {
      orderId: parsed.orderId ?? null,
      userId: parsed.userId ?? null,
    };
  } catch {
    return { orderId: raw, userId: null };
  }
};

export const seatHoldExists = async (seatId: string): Promise<boolean> => {
  const redis = getRedis();
  const exists = await redis.exists(holdKey(seatId));
  return exists === 1;
};

export const tryCreateSeatHold = async (
  seatId: string,
  payload: SeatHoldPayload = { orderId: null, userId: null },
): Promise<boolean> => {
  const redis = getRedis();
  const result = await redis.set(holdKey(seatId), serialize(payload), {
    NX: true,
    EX: env.SEAT_HOLD_TTL_SECONDS,
  });
  return result === "OK";
};

export const updateSeatHold = async (
  seatId: string,
  payload: SeatHoldPayload,
): Promise<void> => {
  const redis = getRedis();
  const key = holdKey(seatId);
  const ttl = await redis.ttl(key);
  if (ttl > 0) {
    await redis.set(key, serialize(payload), { EX: ttl });
    return;
  }
  await redis.set(key, serialize(payload), { EX: env.SEAT_HOLD_TTL_SECONDS });
};

export const getSeatHold = async (seatId: string): Promise<SeatHoldPayload | null> => {
  const redis = getRedis();
  const raw = await redis.get(holdKey(seatId));
  return deserialize(raw);
};

export const deleteSeatHold = async (seatId: string): Promise<void> => {
  const redis = getRedis();
  await redis.del(holdKey(seatId));
};

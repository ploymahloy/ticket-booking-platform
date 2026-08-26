import { env } from "../config/env.ts";
import { prisma } from "./prisma.ts";
import { getRedis, getRedisSubscriber } from "./redis.ts";
import { holdKey, seatHoldExists } from "./seatHold.ts";

const HOLD_KEY_PREFIX = "hold:seat:";

let reconcileTimer: NodeJS.Timeout | null = null;
let listening = false;

/**
 * Release a seat in PostgreSQL when its Redis hold has expired (or is missing).
 * No-op if the hold key still exists, or if the seat/order is no longer PENDING/RESERVED.
 */
export const releaseExpiredHold = async (seatId: string): Promise<boolean> => {
  if (await seatHoldExists(seatId)) {
    return false;
  }

  return prisma.$transaction(async (tx) => {
    const seat = await tx.seat.findUnique({
      where: { id: seatId },
      select: { id: true, status: true, eventId: true },
    });

    if (!seat || seat.status !== "RESERVED") {
      return false;
    }

    const pendingOrder = await tx.order.findFirst({
      where: { seatId, status: "PENDING" },
      orderBy: { createdAt: "desc" },
    });

    if (!pendingOrder) {
      return false;
    }

    await tx.seat.update({
      where: { id: seatId },
      data: { status: "AVAILABLE" },
    });

    await tx.event.update({
      where: { id: seat.eventId },
      data: { availableSeats: { increment: 1 } },
    });

    await tx.order.update({
      where: { id: pendingOrder.id },
      data: { status: "FAILED" },
    });

    return true;
  });
};

const parseSeatIdFromExpiredKey = (key: string): string | null => {
  if (!key.startsWith(HOLD_KEY_PREFIX)) {
    return null;
  }
  const seatId = key.slice(HOLD_KEY_PREFIX.length);
  return seatId.length > 0 ? seatId : null;
};

export const startHoldExpiryListener = async (): Promise<void> => {
  if (listening) {
    return;
  }

  const subscriber = getRedisSubscriber();
  await subscriber.pSubscribe("__keyevent@*__:expired", (message) => {
    const seatId = parseSeatIdFromExpiredKey(message);
    if (!seatId) {
      return;
    }
    void releaseExpiredHold(seatId).catch((err) => {
      console.error(`Failed to release expired hold for seat ${seatId}:`, err);
    });
  });

  listening = true;
};

export const stopHoldExpiryListener = async (): Promise<void> => {
  if (!listening) {
    return;
  }

  try {
    const subscriber = getRedisSubscriber();
    await subscriber.pUnsubscribe("__keyevent@*__:expired");
  } catch {
    // Subscriber may already be closed during shutdown.
  }

  listening = false;
};

export const reconcileExpiredHolds = async (): Promise<number> => {
  const reservedSeats = await prisma.seat.findMany({
    where: { status: "RESERVED" },
    select: { id: true },
  });

  let released = 0;
  for (const seat of reservedSeats) {
    const didRelease = await releaseExpiredHold(seat.id);
    if (didRelease) {
      released += 1;
    }
  }
  return released;
};

export const startHoldReconcileWorker = (): void => {
  if (reconcileTimer) {
    return;
  }

  reconcileTimer = setInterval(() => {
    void reconcileExpiredHolds().catch((err) => {
      console.error("Hold reconcile worker failed:", err);
    });
  }, env.HOLD_RECONCILE_INTERVAL_MS);

  // Allow the process to exit even if the timer is still scheduled.
  reconcileTimer.unref?.();
};

export const stopHoldReconcileWorker = (): void => {
  if (reconcileTimer) {
    clearInterval(reconcileTimer);
    reconcileTimer = null;
  }
};

/** Ensures Redis keyspace notifications for expired keys are enabled (best-effort). */
export const ensureKeyspaceNotifications = async (): Promise<void> => {
  const redis = getRedis();
  try {
    const current = await redis.configGet("notify-keyspace-events");
    const value = current["notify-keyspace-events"] ?? "";
    if (!value.includes("E") || !value.includes("x")) {
      await redis.configSet("notify-keyspace-events", "Ex");
    }
  } catch (err) {
    console.warn("Could not configure Redis notify-keyspace-events:", err);
  }
};

export { holdKey };

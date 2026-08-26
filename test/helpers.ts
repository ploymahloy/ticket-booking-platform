import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import { createApp } from "../src/app.ts";
import {
  ensureKeyspaceNotifications,
  startHoldExpiryListener,
  startHoldReconcileWorker,
  stopHoldExpiryListener,
  stopHoldReconcileWorker,
} from "../src/lib/holdExpiry.ts";
import { prisma } from "../src/lib/prisma.ts";
import { connectRedis, disconnectRedis, getRedis } from "../src/lib/redis.ts";

export type SeededFixture = {
  eventId: string;
  seatId: string;
  userIds: string[];
  seatIds: string[];
};

export const resetStores = async (): Promise<void> => {
  await prisma.order.deleteMany();
  await prisma.seat.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();

  const redis = getRedis();
  const keys = await redis.keys("*");
  if (keys.length > 0) {
    await redis.del(keys);
  }
};

export const seedUsers = async (count: number): Promise<string[]> => {
  const users = await Promise.all(
    Array.from({ length: count }, (_, i) =>
      prisma.user.create({
        data: {
          email: `user-${i}-${randomUUID()}@example.com`,
          passwordHash: "hash",
        },
        select: { id: true },
      }),
    ),
  );
  return users.map((u) => u.id);
};

export const seedEventWithSeats = async (
  seatCount: number,
): Promise<{ eventId: string; seatIds: string[] }> => {
  const event = await prisma.event.create({
    data: {
      name: `Event ${randomUUID()}`,
      totalSeats: seatCount,
      availableSeats: seatCount,
      saleStartTime: new Date(),
    },
  });

  const seats = await Promise.all(
    Array.from({ length: seatCount }, (_, i) =>
      prisma.seat.create({
        data: {
          eventId: event.id,
          seatNumber: `A${i + 1}`,
          status: "AVAILABLE",
          price: "25.00",
        },
        select: { id: true },
      }),
    ),
  );

  return { eventId: event.id, seatIds: seats.map((s) => s.id) };
};

export const seedConcurrencyFixture = async (
  userCount: number,
): Promise<SeededFixture> => {
  const userIds = await seedUsers(userCount);
  const { eventId, seatIds } = await seedEventWithSeats(1);
  return {
    eventId,
    seatId: seatIds[0]!,
    userIds,
    seatIds,
  };
};

export type TestServer = {
  baseUrl: string;
  server: Server;
};

export const startTestServer = async (): Promise<TestServer> => {
  await prisma.$connect();
  await connectRedis();
  await ensureKeyspaceNotifications();
  await startHoldExpiryListener();
  startHoldReconcileWorker();

  const app = createApp();
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });

  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Failed to bind test server");
  }

  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    server,
  };
};

export const stopTestServer = async (testServer: TestServer): Promise<void> => {
  await new Promise<void>((resolve, reject) => {
    testServer.server.close((err) => (err ? reject(err) : resolve()));
  });
  stopHoldReconcileWorker();
  await stopHoldExpiryListener();
  await disconnectRedis();
  await prisma.$disconnect();
};

export const postReservation = async (
  baseUrl: string,
  body: { userId: string; eventId: string; seatId: string },
): Promise<{ status: number; json: unknown }> => {
  const response = await fetch(`${baseUrl}/api/reservations`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await response.json();
  return { status: response.status, json };
};

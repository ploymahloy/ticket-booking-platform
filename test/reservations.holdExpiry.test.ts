import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { reconcileExpiredHolds } from "../src/lib/holdExpiry.ts";
import { deleteSeatHold, holdKey } from "../src/lib/seatHold.ts";
import { getRedis } from "../src/lib/redis.ts";
import { prisma } from "../src/lib/prisma.ts";
import {
  postReservation,
  resetStores,
  seedEventWithSeats,
  seedUsers,
  startTestServer,
  stopTestServer,
  type TestServer,
} from "./helpers.ts";

describe("seat hold expiry", () => {
  let testServer: TestServer;

  before(async () => {
    testServer = await startTestServer();
  });

  after(async () => {
    await stopTestServer(testServer);
  });

  beforeEach(async () => {
    await resetStores();
  });

  test("expired hold without payment restores seat to AVAILABLE and fails order", async () => {
    const [userId] = await seedUsers(1);
    const { eventId, seatIds } = await seedEventWithSeats(1);
    const seatId = seatIds[0]!;

    const reserved = await postReservation(testServer.baseUrl, {
      userId: userId!,
      eventId,
      seatId,
    });
    assert.equal(reserved.status, 201);

    // Simulate TTL expiry by deleting the hold key, then reconcile (covers missed notifications).
    await deleteSeatHold(seatId);
    assert.equal(await getRedis().exists(holdKey(seatId)), 0);

    const released = await reconcileExpiredHolds();
    assert.equal(released, 1);

    const seat = await prisma.seat.findUniqueOrThrow({ where: { id: seatId } });
    assert.equal(seat.status, "AVAILABLE");

    const event = await prisma.event.findUniqueOrThrow({ where: { id: eventId } });
    assert.equal(event.availableSeats, 1);

    const orders = await prisma.order.findMany({ where: { seatId } });
    assert.equal(orders.length, 1);
    assert.equal(orders[0]!.status, "FAILED");
  });

  test("keyspace expiry notification releases unpaid hold", async () => {
    const [userId] = await seedUsers(1);
    const { eventId, seatIds } = await seedEventWithSeats(1);
    const seatId = seatIds[0]!;

    // Create a short-lived hold-like key by reserving then replacing TTL via Redis.
    const reserved = await postReservation(testServer.baseUrl, {
      userId: userId!,
      eventId,
      seatId,
    });
    assert.equal(reserved.status, 201);

    const redis = getRedis();
    await redis.expire(holdKey(seatId), 1);

    const deadline = Date.now() + 8_000;
    let seatStatus = "RESERVED";
    while (Date.now() < deadline) {
      const seat = await prisma.seat.findUniqueOrThrow({ where: { id: seatId } });
      seatStatus = seat.status;
      if (seatStatus === "AVAILABLE") {
        break;
      }
      await new Promise((r) => setTimeout(r, 200));
    }

    assert.equal(seatStatus, "AVAILABLE");

    const order = await prisma.order.findFirstOrThrow({ where: { seatId } });
    assert.equal(order.status, "FAILED");
  });
});

import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { holdKey } from "../src/lib/seatHold.ts";
import { getRedis } from "../src/lib/redis.ts";
import { prisma } from "../src/lib/prisma.ts";
import {
  postReservation,
  resetStores,
  seedConcurrencyFixture,
  seedEventWithSeats,
  seedUsers,
  startTestServer,
  stopTestServer,
  type TestServer,
} from "./helpers.ts";

describe("POST /api/reservations concurrency", () => {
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

  test("exactly one of 50 concurrent reservations for the same seat succeeds", async () => {
    const fixture = await seedConcurrencyFixture(50);

    const results = await Promise.all(
      fixture.userIds.map((userId) =>
        postReservation(testServer.baseUrl, {
          userId,
          eventId: fixture.eventId,
          seatId: fixture.seatId,
        }),
      ),
    );

    const successes = results.filter((r) => r.status === 201);
    const conflicts = results.filter((r) => r.status === 409);

    assert.equal(successes.length, 1, `expected 1 success, got ${successes.length}`);
    assert.equal(conflicts.length, 49, `expected 49 conflicts, got ${conflicts.length}`);

    const seat = await prisma.seat.findUniqueOrThrow({
      where: { id: fixture.seatId },
    });
    assert.equal(seat.status, "RESERVED");

    const event = await prisma.event.findUniqueOrThrow({
      where: { id: fixture.eventId },
    });
    assert.equal(event.availableSeats, 0);

    const orders = await prisma.order.findMany({
      where: { seatId: fixture.seatId },
    });
    assert.equal(orders.length, 1);
    assert.equal(orders[0]!.status, "PENDING");

    const holdExists = await getRedis().exists(holdKey(fixture.seatId));
    assert.equal(holdExists, 1);
  });
});

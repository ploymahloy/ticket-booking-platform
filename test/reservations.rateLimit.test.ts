import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import {
  postReservation,
  resetStores,
  seedEventWithSeats,
  seedUsers,
  startTestServer,
  stopTestServer,
  type TestServer,
} from "./helpers.ts";

describe("POST /api/reservations rate limiting", () => {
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

  test("11th request from the same user within one minute receives 429", async () => {
    const [userId] = await seedUsers(1);
    const { eventId, seatIds } = await seedEventWithSeats(11);

    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      const result = await postReservation(testServer.baseUrl, {
        userId: userId!,
        eventId,
        seatId: seatIds[i]!,
      });
      statuses.push(result.status);
    }

    const allowed = statuses.slice(0, 10);
    const blocked = statuses[10];

    assert.ok(
      allowed.every((s) => s === 201 || s === 409),
      `first 10 should be 201 or 409, got ${allowed.join(",")}`,
    );
    assert.equal(blocked, 429);
  });
});

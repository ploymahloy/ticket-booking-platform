import { prisma } from "../lib/prisma.ts";
import {
  deleteSeatHold,
  seatHoldExists,
  tryCreateSeatHold,
  updateSeatHold,
} from "../lib/seatHold.ts";
import { acquireSeatLock, releaseSeatLock } from "../lib/seatLock.ts";
import { AppError } from "../middleware/errorHandler.ts";

export type CreateReservationInput = {
  userId: string;
  eventId: string;
  seatId: string;
};

/**
 * Reserve a seat under a Redis Redlock-style seat lock and a 10-minute hold.
 * Concurrent attempts for the same seatId yield exactly one success; others get 409.
 */
export const createReservation = async ({
  userId,
  eventId,
  seatId,
}: CreateReservationInput) => {
  const lock = await acquireSeatLock(seatId);
  if (!lock) {
    throw AppError(409, "Seat is not available");
  }

  try {
    if (await seatHoldExists(seatId)) {
      throw AppError(409, "Seat is not available");
    }

    const user = await prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { id: true },
    });

    if (!user) {
      throw AppError(404, "User not found");
    }

    const event = await prisma.event.findFirst({
      where: { id: eventId, deletedAt: null },
      select: { id: true, availableSeats: true },
    });

    if (!event) {
      throw AppError(404, "Event not found");
    }

    const seat = await prisma.seat.findFirst({
      where: { id: seatId, eventId },
    });

    if (!seat) {
      throw AppError(404, "Seat not found for this event");
    }

    if (seat.status !== "AVAILABLE") {
      throw AppError(409, "Seat is not available");
    }

    const holdCreated = await tryCreateSeatHold(seatId, {
      orderId: null,
      userId,
    });

    if (!holdCreated) {
      throw AppError(409, "Seat is not available");
    }

    try {
      const result = await prisma.$transaction(async (tx) => {
        const updated = await tx.seat.updateMany({
          where: { id: seat.id, status: "AVAILABLE" },
          data: {
            status: "RESERVED",
            version: { increment: 1 },
          },
        });

        if (updated.count !== 1) {
          throw AppError(409, "Seat is not available");
        }

        await tx.event.update({
          where: { id: eventId },
          data: { availableSeats: { decrement: 1 } },
        });

        const order = await tx.order.create({
          data: {
            userId,
            eventId,
            seatId,
            status: "PENDING",
            amount: seat.price,
          },
        });

        const updatedSeat = await tx.seat.findUniqueOrThrow({
          where: { id: seat.id },
        });

        return { order, updatedSeat };
      });

      await updateSeatHold(seatId, {
        orderId: result.order.id,
        userId,
      });

      return {
        order: {
          id: result.order.id,
          userId: result.order.userId,
          eventId: result.order.eventId,
          seatId: result.order.seatId,
          status: result.order.status,
          amount: result.order.amount,
          createdAt: result.order.createdAt,
        },
        seat: {
          id: result.updatedSeat.id,
          seatNumber: result.updatedSeat.seatNumber,
          status: result.updatedSeat.status,
          price: result.updatedSeat.price,
          version: result.updatedSeat.version,
        },
      };
    } catch (err) {
      await deleteSeatHold(seatId);
      throw err;
    }
  } finally {
    await releaseSeatLock(lock);
  }
};

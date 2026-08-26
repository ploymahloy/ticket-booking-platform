import { prisma } from "../lib/prisma.ts";
import { AppError } from "../middleware/errorHandler.ts";

export type CreateReservationInput = {
  userId: string;
  eventId: string;
  seatId: string;
};

/**
 * Baseline reservation path — intentionally non-thread-safe.
 * No transaction, no SELECT FOR UPDATE, no optimistic version check.
 * Use for concurrency baseline testing only.
 */
export const createReservation = async ({
  userId,
  eventId,
  seatId,
}: CreateReservationInput) => {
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

  // Race window: concurrent requests can both pass the AVAILABLE check above.
  const updatedSeat = await prisma.seat.update({
    where: { id: seat.id },
    data: { status: "RESERVED" },
  });

  await prisma.event.update({
    where: { id: eventId },
    data: { availableSeats: { decrement: 1 } },
  });

  const order = await prisma.order.create({
    data: {
      userId,
      eventId,
      seatId,
      status: "PENDING",
      amount: seat.price,
    },
  });

  return {
    order: {
      id: order.id,
      userId: order.userId,
      eventId: order.eventId,
      seatId: order.seatId,
      status: order.status,
      amount: order.amount,
      createdAt: order.createdAt,
    },
    seat: {
      id: updatedSeat.id,
      seatNumber: updatedSeat.seatNumber,
      status: updatedSeat.status,
      price: updatedSeat.price,
      version: updatedSeat.version,
    },
  };
};

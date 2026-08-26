import { prisma } from "../lib/prisma.ts";
import { AppError } from "../middleware/errorHandler.ts";

export const listEvents = async () => {
  return prisma.event.findMany({
    where: { deletedAt: null },
    select: {
      id: true,
      name: true,
      totalSeats: true,
      availableSeats: true,
      saleStartTime: true,
    },
    orderBy: { saleStartTime: "asc" },
  });
};

export const listSeatsForEvent = async (eventId: string) => {
  const event = await prisma.event.findFirst({
    where: { id: eventId, deletedAt: null },
    select: { id: true },
  });

  if (!event) {
    throw AppError(404, "Event not found");
  }

  return prisma.seat.findMany({
    where: { eventId },
    select: {
      id: true,
      seatNumber: true,
      status: true,
      price: true,
      version: true,
    },
    orderBy: { seatNumber: "asc" },
  });
};

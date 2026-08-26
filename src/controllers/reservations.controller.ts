import type { RequestHandler } from "express";
import { z } from "zod";
import * as reservationsService from "../services/reservations.service.ts";

const createReservationSchema = z.object({
  userId: z.string().uuid(),
  eventId: z.string().uuid(),
  seatId: z.string().uuid(),
});

export const createReservation: RequestHandler = async (req, res, next) => {
  try {
    const body = createReservationSchema.parse(req.body);
    const result = await reservationsService.createReservation(body);
    res.status(201).json({ data: result });
  } catch (err) {
    next(err);
  }
};

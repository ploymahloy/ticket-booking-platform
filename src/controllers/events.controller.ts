import type { RequestHandler } from "express";
import { z } from "zod";
import { AppError } from "../middleware/errorHandler.ts";
import * as eventsService from "../services/events.service.ts";

const eventIdSchema = z.string().uuid();

export const listEvents: RequestHandler = async (_req, res, next) => {
  try {
    const events = await eventsService.listEvents();
    res.status(200).json({ data: events });
  } catch (err) {
    next(err);
  }
};

export const listEventSeats: RequestHandler = async (req, res, next) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    if (!id) {
      throw AppError(400, "Event id is required");
    }

    const eventId = eventIdSchema.parse(id);
    const seats = await eventsService.listSeatsForEvent(eventId);
    res.status(200).json({ data: seats });
  } catch (err) {
    next(err);
  }
};

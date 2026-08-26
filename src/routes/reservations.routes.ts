import { Router } from "express";
import * as reservationsController from "../controllers/reservations.controller.ts";
import { reservationRateLimit } from "../middleware/rateLimit.ts";

export const reservationsRouter = Router();

reservationsRouter.post(
  "/",
  reservationRateLimit,
  reservationsController.createReservation,
);

import { Router } from "express";
import * as reservationsController from "../controllers/reservations.controller.ts";

export const reservationsRouter = Router();

reservationsRouter.post("/", reservationsController.createReservation);

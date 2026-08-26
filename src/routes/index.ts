import { Router } from "express";
import { eventsRouter } from "./events.routes.ts";
import { reservationsRouter } from "./reservations.routes.ts";

export const apiRouter = Router();

apiRouter.use("/events", eventsRouter);
apiRouter.use("/reservations", reservationsRouter);

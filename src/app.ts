import express from "express";
import { apiRouter } from "./routes/index.ts";
import { errorHandler } from "./middleware/errorHandler.ts";

export const createApp = () => {
  const app = express();

  app.use(express.json());

  app.get("/health", (_req, res) => {
    res.status(200).json({ status: "ok" });
  });

  app.use("/api", apiRouter);
  app.use(errorHandler);

  return app;
};

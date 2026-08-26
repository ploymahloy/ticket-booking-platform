import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";

export type AppError = Error & {
  statusCode: number;
  name: "AppError";
};

export const AppError = (statusCode: number, message: string): AppError => {
  const error = new Error(message) as AppError;
  error.name = "AppError";
  error.statusCode = statusCode;
  return error;
};

const isAppError = (err: unknown): err is AppError =>
  err instanceof Error && err.name === "AppError" && typeof (err as AppError).statusCode === "number";

export const errorHandler = (
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void => {
  if (isAppError(err)) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: "Validation failed",
      details: err.flatten().fieldErrors,
    });
    return;
  }

  console.error(err);
  res.status(500).json({ error: "Internal server error" });
};

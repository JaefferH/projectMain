import { Prisma } from "@prisma/client";
import { NextFunction, Request, Response } from "express";
import { AppError } from "../shared/errors/AppError";
import { ApiResponse } from "../shared/responses/ApiResponse";

const UNAVAILABLE = "The school database is not reachable. Nothing was saved. Please try again later.";

function describe(err: any): [number, string] {
  if (err instanceof AppError) return [err.statusCode, err.message];
  if (err instanceof Prisma.PrismaClientInitializationError) return [503, UNAVAILABLE];
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") return [409, "A record with these details already exists."];
    if (err.code === "P2003") return [409, "This record is still used by other records."];
    if (err.code === "P2025") return [404, "That record no longer exists."];
    if (["P2028", "P2034"].includes(err.code)) return [503, "The server is busy. Nothing was saved. Please try again."];
    if (["P1001", "P1002", "P1008", "P1017", "P2024"].includes(err.code)) return [503, UNAVAILABLE];
  }
  if (err?.type === "entity.too.large") return [413, "That request is too large."];
  if (err?.type === "entity.parse.failed") return [400, "The request could not be read."];
  return [500, "Something went wrong on the server. Nothing was saved."];
}

export function errorMiddleware(err: Error, _req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) return next(err);
  const [status, message] = describe(err);
  if (status >= 500) console.error(err);
  res.status(status).json(ApiResponse.error(message));
}

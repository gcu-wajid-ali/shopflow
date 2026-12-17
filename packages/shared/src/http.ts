import type { Request, Response, NextFunction, RequestHandler } from "express";
import { ZodError, type ZodSchema } from "zod";
import { extractBearerToken, verifyToken, type JwtPayload } from "./jwt.js";
import { getJwtSecret } from "./env.js";

export function sendError(res: Response, status: number, message: string): void {
  res.status(status).json({ error: message });
}

export function validateBody<T>(schema: ZodSchema<T>): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      req.body = schema.parse(req.body);
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        sendError(res, 400, err.errors.map((e) => e.message).join("; "));
        return;
      }
      next(err);
    }
  };
}

export interface AuthenticatedRequest extends Request {
  user?: JwtPayload;
}

export function requireAuth(): RequestHandler {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const token = extractBearerToken(req.header("authorization"));
    if (!token) {
      sendError(res, 401, "Authorisation required. Provide a Bearer token.");
      return;
    }
    try {
      req.user = verifyToken(getJwtSecret(), token);
      next();
    } catch {
      sendError(res, 401, "Invalid or expired token.");
    }
  };
}
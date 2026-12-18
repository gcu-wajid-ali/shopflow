import type { Request, Response, NextFunction, RequestHandler } from "express";
import { ZodError, type ZodSchema } from "zod";
import { extractBearerToken, verifyToken, type JwtPayload } from "./jwt.js";
import { getInternalServiceSecret, getJwtSecret } from "./env.js";

export const INTERNAL_SECRET_HEADER = "x-internal-service-secret";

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

/**
 * Allows only callers that know INTERNAL_SERVICE_SECRET.
 * Used for internal routes such as POST /notify (not for end users).
 */
export function requireInternalSecret(): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    let expected: string;
    try {
      expected = getInternalServiceSecret();
    } catch {
      sendError(res, 503, "INTERNAL_SERVICE_SECRET is not configured.");
      return;
    }
    const provided = req.header(INTERNAL_SECRET_HEADER)?.trim() ?? "";
    if (!provided || provided !== expected) {
      sendError(res, 403, "Forbidden. Internal service credential required.");
      return;
    }
    next();
  };
}
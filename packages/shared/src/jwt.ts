import jwt, { type SignOptions } from "jsonwebtoken";
import { z } from "zod";

export const jwtPayloadSchema = z.object({
  sub: z.string().uuid(),
  email: z.string().email(),
});

export type JwtPayload = z.infer<typeof jwtPayloadSchema>;

export function signToken(
  secret: string,
  payload: JwtPayload,
  expiresIn: SignOptions["expiresIn"] = "7d"
): string {
  const options: SignOptions = { expiresIn };
  return jwt.sign(payload, secret, options);
}

export function verifyToken(secret: string, token: string): JwtPayload {
  const decoded = jwt.verify(token, secret);
  return jwtPayloadSchema.parse(decoded);
}

export function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader?.startsWith("Bearer ")) return null;
  const token = authHeader.slice("Bearer ".length).trim();
  return token.length > 0 ? token : null;
}
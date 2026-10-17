import type { NextFunction, Request, Response } from "express";
import type { Config } from "../config";
import type { Db } from "../db/adapter";
import { SESSION_COOKIE, userForSession, type SessionUser } from "../auth/sessions";
import { GameError } from "../errors";

declare module "express-serve-static-core" {
  interface Request {
    user?: SessionUser;
    sessionToken?: string;
  }
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

export function securityHeaders(_req: Request, res: Response, next: NextFunction) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("Cache-Control", "no-store");
  next();
}

/**
 * CSRF defence for state-changing requests: the session cookie is SameSite=Lax, POST bodies must be JSON
 * (which cross-site forms cannot send without a CORS preflight we never grant), and a present Origin header
 * must be one of ours.
 */
export function csrfGuard(config: Config) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return next();
    if (!req.is("application/json")) return next(new GameError("bad_content_type", "Requests must be JSON.", 415));
    const origin = req.get("origin");
    if (origin && !config.allowedOrigins.includes(origin)) return next(new GameError("bad_origin", "Request origin not allowed.", 403));
    next();
  };
}

export function sessionLoader(db: Db) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
      if (token) {
        const user = await userForSession(db, token);
        if (user) {
          req.user = user;
          req.sessionToken = token;
        }
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requireUser(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(new GameError("unauthenticated", "Please sign in.", 401));
  next();
}

/** Server-side admin check on every admin route (the role is read from the database with the session). */
export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(new GameError("unauthenticated", "Please sign in.", 401));
  if (req.user.role !== "admin") return next(new GameError("forbidden", "Admins only.", 403));
  next();
}

/** Fixed-window in-memory rate limiter. Good enough for a single-process server. */
export function rateLimit(opts: { windowMs: number; max: number; key: (req: Request) => string; name: string }) {
  const hits = new Map<string, { count: number; reset: number }>();
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
  }, opts.windowMs);
  sweep.unref();
  return (req: Request, _res: Response, next: NextFunction) => {
    const now = Date.now();
    const k = `${opts.name}:${opts.key(req)}`;
    const entry = hits.get(k);
    if (!entry || entry.reset <= now) {
      hits.set(k, { count: 1, reset: now + opts.windowMs });
      return next();
    }
    entry.count += 1;
    if (entry.count > opts.max) return next(new GameError("rate_limited", "Slow down a little and try again.", 429));
    next();
  };
}

export const clientIp = (req: Request) => req.ip ?? req.socket.remoteAddress ?? "unknown";

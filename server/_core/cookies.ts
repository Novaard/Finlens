import type { CookieOptions, Request } from "express";
import { ENV } from "./env";

function isSecureRequest(req: Request) {
  if (req.protocol === "https") return true;

  const forwardedProto = req.headers["x-forwarded-proto"];
  if (!forwardedProto) return false;

  const protoList = Array.isArray(forwardedProto)
    ? forwardedProto
    : forwardedProto.split(",");

  return protoList.some(proto => proto.trim().toLowerCase() === "https");
}

/**
 * Session cookie flags.
 *
 * `sameSite: "lax"`, not `"none"`. Two things were wrong with `"none"`:
 *
 * 1. A browser discards a `SameSite=None` cookie that is not also `Secure`, so
 *    over plain HTTP -- which includes the documented local dev server -- the
 *    session cookie was silently dropped and every sign-in appeared to succeed
 *    and then immediately log the user back out.
 * 2. Over HTTPS it attached the session to every cross-site request, and there
 *    is no CSRF token, Origin check, or CORS allowlist anywhere in the server
 *    to compensate.
 *
 * FinLens is a single-origin app -- the API and the client are served by the
 * same Express process -- so `lax` costs nothing and closes both.
 */
export function getSessionCookieOptions(
  req: Request
): Pick<CookieOptions, "domain" | "httpOnly" | "path" | "sameSite" | "secure"> {
  return {
    httpOnly: true,
    path: "/",
    sameSite: "lax",
    // Always Secure in production, even behind a proxy that failed to forward
    // the protocol header; in development, only when the request really is TLS.
    secure: ENV.isProduction || isSecureRequest(req),
  };
}

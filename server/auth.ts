/**
 * FinLens local accounts.
 *
 * Replaces the platform OAuth the project was scaffolded with, so FinLens runs
 * standalone. An account exists only to scope a watchlist, portfolio, and
 * alerts to one person; there is no third party involved.
 *
 * Passwords are hashed with scrypt (Node's built-in, memory-hard KDF) using a
 * per-password random salt, and compared in constant time. Sessions are signed
 * JWTs held in an httpOnly cookie.
 */

import { randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import { parse as parseCookieHeader } from "cookie";
import type { Request } from "express";
import { jwtVerify, SignJWT } from "jose";
import type { User } from "../drizzle/schema";
import { ENV } from "./_core/env";
import { getUserByEmail, getUserByOpenId, touchLastSignedIn, upsertUser } from "./db";

const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: Buffer,
  keylen: number,
) => Promise<Buffer>;

const SCRYPT_KEY_BYTES = 64;
const SALT_BYTES = 16;
const SESSION_TTL_SECONDS = ONE_YEAR_MS / 1000;

/**
 * The signing key for session cookies.
 *
 * In production a missing `JWT_SECRET` is fatal: silently falling back to a
 * generated key would mint sessions that every restart invalidates, and a
 * hardcoded default would let anyone forge one.
 */
let cachedKey: Uint8Array | null = null;
function sessionKey(): Uint8Array {
  if (cachedKey) return cachedKey;
  const secret = ENV.cookieSecret;
  if (!secret) {
    if (ENV.isProduction) {
      throw new Error("JWT_SECRET must be set in production; it signs every session cookie.");
    }
    console.warn("[Auth] JWT_SECRET is not set. Generating an ephemeral development key — sessions end on restart.");
    cachedKey = new TextEncoder().encode(randomBytes(48).toString("base64url"));
    return cachedKey;
  }
  // jose accepts any-length bytes as an HMAC key, so a three-character secret
  // silently produces forgeable session cookies. 32 bytes is the minimum that
  // matches the HS256 output size.
  const encoded = new TextEncoder().encode(secret);
  if (encoded.length < 32) {
    const message =
      `JWT_SECRET is only ${encoded.length} bytes. It signs every session cookie and must be at least 32. ` +
      "Generate one with: openssl rand -base64 32";
    if (ENV.isProduction) throw new Error(message);
    console.warn(`[Auth] ${message}`);
  }
  cachedKey = encoded;
  return cachedKey;
}

// ---------------------------------------------------------------------------
// Password hashing
// ---------------------------------------------------------------------------

/** Produces `scrypt$<salt-hex>$<hash-hex>`. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const derived = await scryptAsync(password, salt, SCRYPT_KEY_BYTES);
  return `scrypt$${salt.toString("hex")}$${derived.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  if (!stored) return false;
  const [scheme, saltHex, hashHex] = stored.split("$");
  if (scheme !== "scrypt" || !saltHex || !hashHex) return false;

  const expected = Buffer.from(hashHex, "hex");
  const actual = await scryptAsync(password, Buffer.from(saltHex, "hex"), expected.length);
  // Lengths must match before timingSafeEqual, which throws on a mismatch.
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

export async function createSessionToken(openId: string): Promise<string> {
  return new SignJWT({ sub: openId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setIssuer("finlens")
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(sessionKey());
}

/** Reads and verifies the session cookie. Returns null for any invalid session. */
export async function authenticateRequest(req: Request): Promise<User | null> {
  const token = parseCookieHeader(req.headers.cookie ?? "")[COOKIE_NAME];
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, sessionKey(), { issuer: "finlens" });
    const openId = typeof payload.sub === "string" ? payload.sub : null;
    if (!openId) return null;
    return (await getUserByOpenId(openId)) ?? null;
  } catch {
    // Expired, tampered, or signed with a rotated key — all mean "not signed in".
    return null;
  }
}

// ---------------------------------------------------------------------------
// Account operations
// ---------------------------------------------------------------------------

export class AuthError extends Error {}

const normaliseEmail = (email: string) => email.trim().toLowerCase();

export async function registerAccount(input: {
  email: string;
  password: string;
  name?: string;
}): Promise<{ user: User; token: string }> {
  const email = normaliseEmail(input.email);
  if (await getUserByEmail(email)) {
    throw new AuthError("An account with this email already exists.");
  }

  const openId = `local:${randomUUID()}`;
  await upsertUser({
    openId,
    email,
    name: input.name?.trim() || email.split("@")[0],
    passwordHash: await hashPassword(input.password),
    loginMethod: "password",
    lastSignedIn: new Date(),
    // The first account created becomes the admin, which matches a
    // single-operator install and needs no separate bootstrap step.
    role: (await countUsers()) === 0 ? "admin" : "user",
  });

  const user = await getUserByOpenId(openId);
  if (!user) throw new AuthError("The account could not be created.");
  return { user, token: await createSessionToken(openId) };
}

export async function loginWithPassword(input: {
  email: string;
  password: string;
}): Promise<{ user: User; token: string }> {
  const user = await getUserByEmail(normaliseEmail(input.email));
  // The same message for an unknown email and a wrong password, so the response
  // does not reveal which accounts exist.
  const invalid = new AuthError("Email or password is incorrect.");
  if (!user) {
    // Still spend the hashing time, so response timing does not leak existence.
    await hashPassword(input.password);
    throw invalid;
  }
  if (!(await verifyPassword(input.password, user.passwordHash))) throw invalid;

  await touchLastSignedIn(user.id);
  return { user, token: await createSessionToken(user.openId) };
}

/** Used to decide whether the very first account should be an admin. */
async function countUsers(): Promise<number> {
  const { countUsers: count } = await import("./db");
  return count();
}

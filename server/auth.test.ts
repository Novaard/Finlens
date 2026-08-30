/**
 * Auth tests.
 *
 * Covers the two things that must not regress: password hashing/verification,
 * and the session cookie contract. Account creation and login are exercised
 * against a real database in `server/db/db.test.ts`'s sibling setup, so this
 * file focuses on the pure crypto and the router surface.
 */

import { describe, expect, it } from "vitest";
import { COOKIE_NAME } from "../shared/const";
import type { TrpcContext } from "./_core/context";
import { hashPassword, verifyPassword } from "./auth";
import { appRouter } from "./routers";

type CookieCall = { name: string; options: Record<string, unknown> };

function createAuthContext(): { ctx: TrpcContext; clearedCookies: CookieCall[] } {
  const clearedCookies: CookieCall[] = [];

  const ctx: TrpcContext = {
    user: {
      id: 1,
      openId: "local:sample",
      email: "sample@example.com",
      name: "Sample User",
      passwordHash: null,
      loginMethod: "password",
      role: "user",
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    },
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: {
      clearCookie: (name: string, options: Record<string, unknown>) => {
        clearedCookies.push({ name, options });
      },
    } as TrpcContext["res"],
  };

  return { ctx, clearedCookies };
}

describe("password hashing", () => {
  it("verifies a correct password", async () => {
    const hash = await hashPassword("correct horse battery staple");
    expect(await verifyPassword("correct horse battery staple", hash)).toBe(true);
  });

  it("rejects an incorrect password", async () => {
    const hash = await hashPassword("correct horse battery staple");
    expect(await verifyPassword("wrong password entirely", hash)).toBe(false);
  });

  it("salts each hash, so identical passwords never share a digest", async () => {
    const [first, second] = await Promise.all([hashPassword("same password"), hashPassword("same password")]);
    expect(first).not.toBe(second);
    // Both must still verify, proving the salt is stored alongside the digest.
    expect(await verifyPassword("same password", first)).toBe(true);
    expect(await verifyPassword("same password", second)).toBe(true);
  });

  it("never stores the password in the hash", async () => {
    const hash = await hashPassword("plaintext-secret-value");
    expect(hash).not.toContain("plaintext-secret-value");
    expect(hash.startsWith("scrypt$")).toBe(true);
  });

  it("treats a missing or malformed hash as a failed verification", async () => {
    expect(await verifyPassword("anything", null)).toBe(false);
    expect(await verifyPassword("anything", "")).toBe(false);
    expect(await verifyPassword("anything", "notascheme$abc$def")).toBe(false);
    expect(await verifyPassword("anything", "scrypt$onlyonepart")).toBe(false);
  });
});

describe("auth.me", () => {
  it("never exposes the password hash to the client", async () => {
    const { ctx } = createAuthContext();
    const me = await appRouter.createCaller(ctx).auth.me();
    expect(me).not.toBeNull();
    expect(me).not.toHaveProperty("passwordHash");
    expect(me?.email).toBe("sample@example.com");
  });
});

describe("auth.logout", () => {
  it("clears the session cookie and reports success", async () => {
    const { ctx, clearedCookies } = createAuthContext();
    const result = await appRouter.createCaller(ctx).auth.logout();

    expect(result).toEqual({ success: true });
    expect(clearedCookies).toHaveLength(1);
    expect(clearedCookies[0]?.name).toBe(COOKIE_NAME);
    expect(clearedCookies[0]?.options).toMatchObject({
      maxAge: -1,
      secure: true,
      // Lax, never "none". A SameSite=None cookie is dropped by the browser
      // unless it is also Secure -- which silently broke every sign-in over
      // plain HTTP, including local development -- and over HTTPS it attaches
      // the session to cross-site requests, which FinLens has no CSRF token to
      // defend against.
      sameSite: "lax",
      httpOnly: true,
      path: "/",
    });
  });
});

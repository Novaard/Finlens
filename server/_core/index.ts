import "dotenv/config";
import express from "express";
import { createServer } from "http";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { appRouter } from "../routers";
import { refreshMarketCache } from "../scheduledRefresh";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

/**
 * Per-IP request ceiling for the API.
 *
 * Every FinLens procedure is unauthenticated and most fan out to an upstream
 * provider, so one client can turn a single HTTP request into hundreds of
 * outbound calls against a free-tier quota. This is a coarse bound, not a
 * quota system: a normal session opens well under it.
 */
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 300;
const requestCounts = new Map<string, { count: number; resetAt: number }>();

function rateLimitApi(req: express.Request, res: express.Response, next: express.NextFunction) {
  const key = req.ip ?? "unknown";
  const now = Date.now();
  const entry = requestCounts.get(key);

  if (!entry || now > entry.resetAt) {
    requestCounts.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
  } else if (++entry.count > RATE_MAX_REQUESTS) {
    res.setHeader("Retry-After", Math.ceil((entry.resetAt - now) / 1000));
    return res.status(429).json({ error: "Too many requests. Please slow down." });
  }

  // The map is only ever written by live clients, but a long-running process
  // would still accumulate one entry per IP seen; expired ones are dropped
  // opportunistically rather than on a timer.
  if (requestCounts.size > 5_000) {
    for (const [ip, value] of requestCounts) if (now > value.resetAt) requestCounts.delete(ip);
  }
  return next();
}

/**
 * Caps how many procedures one batched request may carry.
 *
 * The client uses `httpBatchLink`, and tRPC 11 exposes no maximum, so a single
 * POST to `/api/trpc/auth.login,auth.login,…?batch=1` would run that many
 * concurrent scrypt derivations -- roughly 16 MB of memory each.
 */
const MAX_BATCH_CALLS = 20;

function limitBatchSize(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (req.query.batch === undefined) return next();
  // The procedure list is the path segment after the mount point.
  const path = req.path.replace(/^\//, "");
  const calls = path ? path.split(",").length : 0;
  if (calls > MAX_BATCH_CALLS) {
    return res.status(413).json({ error: `A batched request may contain at most ${MAX_BATCH_CALLS} calls.` });
  }
  return next();
}

async function startServer() {
  const app = express();
  const server = createServer(app);

  // Trust one proxy hop so `req.protocol` reflects the client's scheme behind a
  // TLS terminator; the session cookie's Secure flag depends on it.
  app.set("trust proxy", 1);

  // Nothing in FinLens uploads a file. The old 50 MB ceiling only ever served
  // to let one request carry thousands of batched procedure calls.
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ limit: "1mb", extended: true }));

  app.post("/api/scheduled/refresh-market-cache", refreshMarketCache);

  app.use("/api/trpc", rateLimitApi, limitBatchSize);
  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
  });
}

startServer().catch(console.error);

import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { User } from "../../drizzle/schema";
import { authenticateRequest } from "../auth";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: User | null;
};

export async function createContext(opts: CreateExpressContextOptions): Promise<TrpcContext> {
  // Authentication is optional: public procedures serve signed-out visitors,
  // and only `protectedProcedure` requires a user.
  const user = await authenticateRequest(opts.req).catch(() => null);
  return { req: opts.req, res: opts.res, user };
}

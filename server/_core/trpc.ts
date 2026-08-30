import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from '@shared/const';
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TrpcContext } from "./context";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
  /**
   * Without this, a failing procedure produced no server output at all: a Yahoo
   * 429 or a locked database surfaced only as a red panel in the browser, with
   * nothing in the log to act on. The message is logged, never the input, which
   * can carry a password on `auth.login`.
   */
  errorFormatter({ shape, error, ctx }) {
    const path = shape.data?.path ?? "unknown";
    if (error.code === "INTERNAL_SERVER_ERROR") {
      console.error(`[tRPC] ${path} ${error.code}:`, error.cause ?? error.message);
    } else if (error.code !== "UNAUTHORIZED") {
      console.warn(`[tRPC] ${path} ${error.code}: ${error.message}`);
    }
    void ctx;
    return shape;
  },
});

export const router = t.router;
export const publicProcedure = t.procedure;

const requireUser = t.middleware(async opts => {
  const { ctx, next } = opts;

  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }

  return next({
    ctx: {
      ...ctx,
      user: ctx.user,
    },
  });
});

export const protectedProcedure = t.procedure.use(requireUser);

export const adminProcedure = t.procedure.use(
  t.middleware(async opts => {
    const { ctx, next } = opts;

    if (!ctx.user || ctx.user.role !== 'admin') {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }

    return next({
      ctx: {
        ...ctx,
        user: ctx.user,
      },
    });
  }),
);

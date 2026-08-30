import { trpc } from "@/lib/trpc";
import { UNAUTHED_ERR_MSG } from '@shared/const';
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink, TRPCClientError } from "@trpc/client";
import { createRoot } from "react-dom/client";
import superjson from "superjson";
import App from "./App";
import "./index.css";

/**
 * Query defaults.
 *
 * With no defaults, react-query refetches on every window focus and every
 * remount with `staleTime: 0`. Each page carefully chooses a `refetchInterval`
 * matched to its provider's cache TTL, and those choices were being defeated by
 * a refetch on every tab switch -- spending free-tier quota to re-fetch data
 * the server was about to serve from cache anyway.
 *
 * 60s of staleness is well inside the shortest server TTL (the order book, at
 * one minute) and far inside the rest.
 */
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
      // A provider that just refused is unlikely to answer on an instant retry,
      // and every page renders an explicit error state rather than hanging.
      retry: 1,
      retryDelay: attempt => Math.min(1_000 * 2 ** attempt, 8_000),
    },
  },
});

/**
 * An expired or missing session is normal for a signed-out visitor: every
 * public page works without one. The sign-in dialog is opened by the control
 * the reader actually clicked, so an unauthorised query is only logged here
 * rather than interrupting them.
 */
const isUnauthorized = (error: unknown) =>
  error instanceof TRPCClientError && error.message === UNAUTHED_ERR_MSG;

queryClient.getQueryCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") {
    const error = event.query.state.error;
    if (!isUnauthorized(error)) console.error("[API Query Error]", error);
  }
});

queryClient.getMutationCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") {
    const error = event.mutation.state.error;
    if (!isUnauthorized(error)) console.error("[API Mutation Error]", error);
  }
});

const trpcClient = trpc.createClient({
  links: [
    httpBatchLink({
      url: "/api/trpc",
      transformer: superjson,
      fetch(input, init) {
        return globalThis.fetch(input, {
          ...(init ?? {}),
          credentials: "include",
        });
      },
    }),
  ],
});

createRoot(document.getElementById("root")!).render(
  <trpc.Provider client={trpcClient} queryClient={queryClient}>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </trpc.Provider>
);

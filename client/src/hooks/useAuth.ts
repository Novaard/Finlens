import { trpc } from "@/lib/trpc";
import { useCallback, useMemo } from "react";

/**
 * FinLens account state.
 *
 * Backed by local accounts (`server/auth.ts`) rather than a third-party
 * identity provider, so the app runs standalone. An account exists only to
 * scope a watchlist, portfolio, and alerts to one person.
 */
export function useAuth() {
  const utils = trpc.useUtils();

  const meQuery = trpc.auth.me.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 5 * 60_000,
  });

  const onAuthenticated = {
    onSuccess: async () => {
      // Refetch rather than writing the response into the cache, so every
      // user-scoped query (watchlist, portfolio, alerts) re-runs as the new user.
      await utils.invalidate();
    },
  };

  const loginMutation = trpc.auth.login.useMutation(onAuthenticated);
  const registerMutation = trpc.auth.register.useMutation(onAuthenticated);
  const logoutMutation = trpc.auth.logout.useMutation({
    onSuccess: async () => {
      utils.auth.me.setData(undefined, null);
      await utils.invalidate();
    },
  });

  const login = useCallback(
    (input: { email: string; password: string }) => loginMutation.mutateAsync(input),
    [loginMutation],
  );

  const register = useCallback(
    (input: { email: string; password: string; name?: string }) => registerMutation.mutateAsync(input),
    [registerMutation],
  );

  const logout = useCallback(async () => {
    await logoutMutation.mutateAsync().catch(() => {
      // A failed logout still means the client should forget the session.
    });
  }, [logoutMutation]);

  return useMemo(
    () => ({
      user: meQuery.data ?? null,
      isAuthenticated: Boolean(meQuery.data),
      loading: meQuery.isLoading,
      pending: loginMutation.isPending || registerMutation.isPending || logoutMutation.isPending,
      error: loginMutation.error ?? registerMutation.error ?? null,
      login,
      register,
      logout,
      refresh: () => meQuery.refetch(),
    }),
    [
      meQuery.data,
      meQuery.isLoading,
      meQuery.refetch,
      loginMutation.isPending,
      loginMutation.error,
      registerMutation.isPending,
      registerMutation.error,
      logoutMutation.isPending,
      login,
      register,
      logout,
    ],
  );
}

'use client';

import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import type { CurrentSession, KlockClient } from '@klock-id/js';
import { createSession, type KlockAuth } from './session.js';

export type { KlockAuth };
export * from './flows.js';

const AuthContext = createContext<KlockAuth | null>(null);

export type KlockProviderProps = {
  client: KlockClient;
  /** Omit to load on mount; pass null for a known signed-out session. */
  initialSession?: CurrentSession | null;
  children: ReactNode;
};

export function KlockProvider({ client, initialSession, children }: KlockProviderProps) {
  // A changed client must not expose the old tenant's permissions, even for a frame.
  const session = useMemo(() => createSession(client, initialSession), [client, initialSession]);
  const state = useSyncExternalStore(session.subscribe, session.snapshot, session.snapshot);
  const auth = useMemo(
    () => ({
      ...state,
      client,
      isAuthenticated: state.user !== null,
      reload: session.reload,
      switchOrganization: session.switchOrganization,
      signOut: session.signOut,
    }),
    [client, session, state],
  );
  return <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('Klock hooks require a KlockProvider');
  return auth;
}

export function useUser() {
  return useAuth().user;
}

export function useOrganization() {
  const { user, switchOrganization } = useAuth();
  return { orgId: user?.orgId, switchOrganization };
}

export function usePermission(permission: string): boolean {
  const user = useUser();
  return Boolean(permission && user?.permissions.includes(permission));
}

export function useRole(role: string): boolean {
  const user = useUser();
  return Boolean(role && user?.roles.includes(role));
}

export function SignedIn({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();
  return !isLoading && isAuthenticated ? children : null;
}

export function SignedOut({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();
  return !isLoading && !isAuthenticated ? children : null;
}

export type ProtectProps = {
  permission?: string;
  anyPermissions?: string[];
  allPermissions?: string[];
  role?: string;
  fallback?: ReactNode;
  children: ReactNode;
};

export function Protect({
  permission,
  anyPermissions,
  allPermissions,
  role,
  fallback = null,
  children,
}: ProtectProps) {
  const user = useUser();
  if (!user) return fallback;
  if (permission && !user.permissions.includes(permission)) return fallback;
  if (role && !user.roles.includes(role)) return fallback;
  if (anyPermissions && !anyPermissions.some((p) => user.permissions.includes(p))) return fallback;
  if (allPermissions && !allPermissions.every((p) => user.permissions.includes(p))) return fallback;
  return children;
}

import type { CurrentSession, KlockClient } from '@klock-id/js';

type Snapshot = {
  user: CurrentSession | null;
  isLoading: boolean;
  error: Error | null;
};

type Actions = {
  reload: () => Promise<CurrentSession | null>;
  switchOrganization: (orgId: string) => Promise<CurrentSession | null>;
};

export type KlockAuth = Snapshot & Actions & {
  client: KlockClient;
  isAuthenticated: boolean;
};

type SessionStore = Actions & {
  subscribe: (listener: () => void) => () => void;
  snapshot: () => Snapshot;
};

export function createSession(client: KlockClient, initialSession?: CurrentSession | null): SessionStore {
  let state: Snapshot = {
    user: initialSession ?? null,
    isLoading: initialSession === undefined,
    error: null,
  };
  const listeners = new Set<() => void>();
  let pending: Promise<void> | undefined;

  function publish(next: Snapshot) {
    state = next;
    for (const listener of listeners) listener();
  }

  async function load(orgId?: string) {
    if (orgId !== undefined) {
      const { response, error } = await client.POST('/auth/session/switch-org', { body: { orgId } });
      if (!response.ok) throw new Error(error?.message ?? response.statusText);
    }
    // Switching returns a token, not the effective permissions for the new org.
    const { data, response, error } = await client.GET('/auth/session/me', { cache: 'no-store' });
    if (response.status === 401) return null;
    if (!data) throw new Error(error?.message ?? response.statusText);
    return data;
  }

  function update(orgId?: string) {
    // Serialize changes to the shared cookie session. Don't publish older grants
    // while a more recent switch or reload is outstanding.
    const result = pending ? pending.then(() => load(orgId)) : load(orgId);
    function settle(user: CurrentSession | null, error: Error | null) {
      if (pending !== settled) return;
      pending = undefined;
      publish({ user, isLoading: false, error });
    }
    const settled = result.then(
      user => settle(user, null),
      cause => settle(null, cause instanceof Error ? cause : new Error(String(cause))),
    );
    pending = settled;
    if (!state.isLoading) publish({ user: null, isLoading: true, error: null });
    return result;
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      if (!pending && state.isLoading) void update();
      return () => { listeners.delete(listener); };
    },
    snapshot: () => state,
    reload: () => update(),
    switchOrganization: (orgId: string) => update(orgId),
  };
}

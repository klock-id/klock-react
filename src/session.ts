import type { CurrentSession, KlockClient } from '@klock-id/js';

type Snapshot = {
  user: CurrentSession | null;
  isLoading: boolean;
  error: Error | null;
};

type Actions = {
  reload: () => Promise<CurrentSession | null>;
  switchOrganization: (orgId: string) => Promise<CurrentSession | null>;
  signOut: () => Promise<void>;
};

export type KlockAuth = Snapshot &
  Actions & {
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
  let channel: BroadcastChannel | undefined;
  let channelTenant: string | undefined;

  function publish(next: Snapshot) {
    state = next;
    ensureChannel(next.user?.tenant);
    for (const listener of listeners) listener();
  }

  function ensureChannel(tenant?: string) {
    if (listeners.size === 0 || !tenant || typeof BroadcastChannel === 'undefined' || channelTenant === tenant) {
      return;
    }
    channel?.close();
    channelTenant = tenant;
    channel = new BroadcastChannel(`klock-session:${tenant}`);
    channel.onmessage = (event: MessageEvent<{ type?: string }>) => {
      if (event.data?.type === 'signed_out') {
        pending = undefined;
        publish({ user: null, isLoading: false, error: null });
      } else if (event.data?.type === 'session_refreshed') {
        void update();
      }
    };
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
      (user) => settle(user, null),
      (cause) => settle(null, cause instanceof Error ? cause : new Error(String(cause))),
    );
    pending = settled;
    if (!state.isLoading) publish({ user: null, isLoading: true, error: null });
    return result;
  }

  async function signOut() {
    const tenant = state.user?.tenant ?? channelTenant;
    const { response, error } = await client.POST('/auth/session/signout');
    if (!response.ok && response.status !== 401) {
      throw new Error(error?.message ?? response.statusText);
    }
    pending = undefined;
    publish({ user: null, isLoading: false, error: null });
    if (tenant && typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(`klock-session:${tenant}`);
      try {
        bc.postMessage({ type: 'signed_out' });
      } finally {
        bc.close();
      }
    }
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      ensureChannel(state.user?.tenant);
      if (!pending && state.isLoading) void update();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          channel?.close();
          channel = undefined;
          channelTenant = undefined;
        }
      };
    },
    snapshot: () => state,
    reload: () => update(),
    switchOrganization: (orgId: string) => update(orgId),
    signOut,
  };
}

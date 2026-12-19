import { useCallback, useState } from 'react';
import type { KlockClient } from '@klock-id/js';
import type { components } from '@klock-id/js';

export type SsoDiscovery = components['schemas']['SsoDiscovery'];
export type SessionTokens = components['schemas']['SessionTokens'];
export type MfaTicket = components['responses']['SecondFactor']['content']['application/json'];
export type LinkAccountInput = {
  linkToken?: string;
  provider?: string;
  providerSub?: string;
  email?: string;
  emailVerified?: boolean;
  name?: string;
  groups?: string[];
};

function messageOf(error: unknown, fallback: string) {
  if (error && typeof error === 'object' && 'message' in error) return String(error.message);
  return fallback;
}

export async function discoverSSO(client: KlockClient, email: string): Promise<SsoDiscovery> {
  const { data, response, error } = await client.POST('/auth/discover', { body: { email } });
  if (!response.ok || !data) throw new Error(messageOf(error, 'Unable to discover SSO provider'));
  return data;
}

export async function startSmsPasswordless(
  client: KlockClient,
  phone: string,
): Promise<{ challengeId: string }> {
  const { data, response, error } = await client.POST('/auth/passwordless/sms/start', {
    body: { phone },
  });
  if (!response.ok || !data) throw new Error(messageOf(error, 'Unable to start SMS sign-in'));
  return data;
}

export async function verifySmsPasswordless(
  client: KlockClient,
  challengeId: string,
  code: string,
): Promise<SessionTokens | MfaTicket> {
  const { data, response, error } = await client.POST('/auth/passwordless/sms/verify', {
    body: { challengeId, code },
  });
  if (!response.ok || !data) throw new Error(messageOf(error, 'Unable to verify SMS code'));
  return data;
}

export async function linkAccount(client: KlockClient, input: LinkAccountInput): Promise<void> {
  const { response, error } = await client.POST('/auth/account/link', { body: input });
  if (!response.ok) throw new Error(messageOf(error, 'Unable to link account'));
}

export async function unlinkAccount(client: KlockClient, provider: string): Promise<void> {
  const { response, error } = await client.DELETE('/auth/account/link/{provider}', {
    params: { path: { provider } },
  });
  if (!response.ok) throw new Error(messageOf(error, 'Unable to unlink account'));
}

export function useSsoDiscovery(client: KlockClient) {
  const [result, setResult] = useState<SsoDiscovery | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const discover = useCallback(
    async (email: string) => {
      setLoading(true);
      setError(null);
      try {
        const next = await discoverSSO(client, email);
        setResult(next);
        return next;
      } catch (cause) {
        const next = cause instanceof Error ? cause : new Error(String(cause));
        setError(next);
        setResult(null);
        return null;
      } finally {
        setLoading(false);
      }
    },
    [client],
  );
  return { result, loading, error, discover };
}

export function useSmsPasswordless(client: KlockClient) {
  const [challengeId, setChallengeId] = useState('');
  const [result, setResult] = useState<SessionTokens | MfaTicket | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const start = useCallback(
    async (phone: string) => {
      setLoading(true);
      setError(null);
      try {
        const challenge = await startSmsPasswordless(client, phone);
        setChallengeId(challenge.challengeId);
        setResult(null);
        return challenge;
      } catch (cause) {
        setError(cause instanceof Error ? cause : new Error(String(cause)));
        return null;
      } finally {
        setLoading(false);
      }
    },
    [client],
  );
  const verify = useCallback(
    async (code: string, id = challengeId) => {
      setLoading(true);
      setError(null);
      try {
        const verified = await verifySmsPasswordless(client, id, code);
        setResult(verified);
        return verified;
      } catch (cause) {
        setError(cause instanceof Error ? cause : new Error(String(cause)));
        return null;
      } finally {
        setLoading(false);
      }
    },
    [client, challengeId],
  );
  return { challengeId, result, loading, error, start, verify };
}

export function useAccountLinking(client: KlockClient) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const link = useCallback(
    async (input: LinkAccountInput) => {
      setLoading(true);
      setError(null);
      try {
        await linkAccount(client, input);
        return true;
      } catch (cause) {
        setError(cause instanceof Error ? cause : new Error(String(cause)));
        return false;
      } finally {
        setLoading(false);
      }
    },
    [client],
  );
  const unlink = useCallback(
    async (provider: string) => {
      setLoading(true);
      setError(null);
      try {
        await unlinkAccount(client, provider);
        return true;
      } catch (cause) {
        setError(cause instanceof Error ? cause : new Error(String(cause)));
        return false;
      } finally {
        setLoading(false);
      }
    },
    [client],
  );
  return { loading, error, link, unlink };
}

import { useCallback, useState } from 'react';
import type { components, KlockClient } from '@klock-id/js';

export type SsoDiscovery = components['schemas']['SsoDiscovery'];
export type SessionTokens = components['schemas']['SessionTokens'];
export type MfaTicket = components['responses']['SecondFactor']['content']['application/json'];
export type AuthBrokers = components['schemas']['AuthBrokers'];
export type OwnSession = components['schemas']['OwnSession'];
export type PasskeyInfo = components['schemas']['Passkey'];
export type UpdateProfileInput = {
  name?: string;
  firstName?: string;
  lastName?: string;
  picture?: string;
};
export type SignInResult =
  | { status: 'signed_in'; tokens: SessionTokens }
  | { status: 'mfa_required'; mfaTicket: string };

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

function toError(cause: unknown): Error {
  return cause instanceof Error ? cause : new Error(String(cause));
}

function toSignInResult(
  status: number,
  data: SessionTokens | MfaTicket | undefined,
  error: unknown,
  fallback: string,
): SignInResult {
  if (status === 202 && data && 'mfaTicket' in data && typeof data.mfaTicket === 'string') {
    return { status: 'mfa_required', mfaTicket: data.mfaTicket };
  }
  if (status >= 200 && status < 300 && data && 'accessToken' in data) {
    return { status: 'signed_in', tokens: data };
  }
  throw new Error(messageOf(error, fallback));
}

// --- Standalone Functions ---

export async function signIn(
  client: KlockClient,
  email: string,
  password: string,
): Promise<SignInResult> {
  const { data, response, error } = await client.POST('/auth/signin', { body: { email, password } });
  return toSignInResult(response.status, data, error, 'Unable to sign in');
}

export async function signUp(
  client: KlockClient,
  email: string,
  password: string,
): Promise<{ enrollmentToken?: string }> {
  const { response, error } = await client.POST('/auth/signup', { body: { email, password } });
  if (!response.ok) throw new Error(messageOf(error, 'Unable to create account'));
  return { enrollmentToken: response.headers.get('X-Klock-Enrollment-Token') ?? undefined };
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

export async function acceptOrganizationInvite(client: KlockClient, secret: string): Promise<void> {
  const { response, error } = await client.POST('/auth/organization/accept', { body: { secret } });
  if (!response.ok) throw new Error(messageOf(error, 'Unable to accept organization invite'));
}

// --- WebAuthn Helpers ---

function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function toBufferSource(value: unknown): BufferSource {
  if (typeof value === 'string') return base64UrlToBytes(value);
  if (value instanceof ArrayBuffer) return value;
  if (ArrayBuffer.isView(value)) {
    const copy = new Uint8Array(value.byteLength);
    copy.set(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
    return copy;
  }
  throw new TypeError('Expected base64url string or binary buffer for WebAuthn field');
}

function decodeCredentialDescriptors(
  descriptors: unknown,
): PublicKeyCredentialDescriptor[] | undefined {
  if (!Array.isArray(descriptors)) return undefined;
  return descriptors.map((item) => {
    const descriptor = item as Record<string, unknown>;
    return {
      ...(descriptor as unknown as PublicKeyCredentialDescriptor),
      id: toBufferSource(descriptor.id),
    };
  });
}

function bytesToBase64Url(buffer: ArrayBuffer | ArrayBufferView): string {
  const bytes =
    buffer instanceof ArrayBuffer
      ? new Uint8Array(buffer)
      : new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  let bin = '';
  for (const byte of bytes) bin += String.fromCharCode(byte);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function serializeCredential(cred: PublicKeyCredential): Record<string, unknown> {
  const response = cred.response as AuthenticatorAttestationResponse & AuthenticatorAssertionResponse;
  return {
    id: cred.id,
    rawId: bytesToBase64Url(cred.rawId),
    type: cred.type,
    ...(cred.authenticatorAttachment ? { authenticatorAttachment: cred.authenticatorAttachment } : {}),
    response: {
      clientDataJSON: bytesToBase64Url(response.clientDataJSON),
      ...(response.attestationObject ? { attestationObject: bytesToBase64Url(response.attestationObject) } : {}),
      ...(response.authenticatorData ? { authenticatorData: bytesToBase64Url(response.authenticatorData) } : {}),
      ...(response.signature ? { signature: bytesToBase64Url(response.signature) } : {}),
      ...(response.userHandle ? { userHandle: bytesToBase64Url(response.userHandle) } : {}),
    },
  };
}

// --- Hooks ---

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
        const next = toError(cause);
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
        setError(toError(cause));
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
        setError(toError(cause));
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
        setError(toError(cause));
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
        setError(toError(cause));
        return false;
      } finally {
        setLoading(false);
      }
    },
    [client],
  );
  return { loading, error, link, unlink };
}

export function useSignIn(client: KlockClient) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const submit = useCallback(
    async (email: string, password: string) => {
      setLoading(true);
      setError(null);
      try {
        return await signIn(client, email, password);
      } catch (cause) {
        setError(toError(cause));
        return null;
      } finally {
        setLoading(false);
      }
    },
    [client],
  );
  return { loading, error, signIn: submit };
}

export function useSignUp(client: KlockClient) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const submit = useCallback(
    async (email: string, password: string) => {
      setLoading(true);
      setError(null);
      try {
        return await signUp(client, email, password);
      } catch (cause) {
        setError(toError(cause));
        return null;
      } finally {
        setLoading(false);
      }
    },
    [client],
  );
  return { loading, error, signUp: submit };
}

export function usePasswordless(client: KlockClient) {
  const [challengeId, setChallengeId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const startEmail = useCallback(
    async (email: string, method: 'otp' | 'magic_link' = 'otp') => {
      setLoading(true);
      setError(null);
      try {
        const { data, response, error: err } = await client.POST('/auth/passwordless/start', {
          body: { email, method },
        });
        if (!response.ok || !data) throw new Error(messageOf(err, 'Unable to start email sign-in'));
        setChallengeId(data.challengeId);
        return data;
      } catch (cause) {
        setError(toError(cause));
        return null;
      } finally {
        setLoading(false);
      }
    },
    [client],
  );

  const verifyEmail = useCallback(
    async (code: string, id = challengeId) => {
      setLoading(true);
      setError(null);
      try {
        const { data, response, error: err } = await client.POST('/auth/passwordless/verify', {
          body: { challengeId: id, code },
        });
        return toSignInResult(response.status, data, err, 'Unable to verify email code');
      } catch (cause) {
        setError(toError(cause));
        return null;
      } finally {
        setLoading(false);
      }
    },
    [client, challengeId],
  );

  const forgotPassword = useCallback(
    async (email: string) => {
      setLoading(true);
      setError(null);
      try {
        const { response, error: err } = await client.POST('/auth/password/forgot', { body: { email } });
        if (!response.ok) throw new Error(messageOf(err, 'Unable to start password reset'));
        return true;
      } catch (cause) {
        setError(toError(cause));
        return false;
      } finally {
        setLoading(false);
      }
    },
    [client],
  );

  const resetPassword = useCallback(
    async (code: string, password: string) => {
      setLoading(true);
      setError(null);
      try {
        const { response, error: err } = await client.POST('/auth/password/reset', {
          body: { code, password },
        });
        if (!response.ok) throw new Error(messageOf(err, 'Unable to reset password'));
        return true;
      } catch (cause) {
        setError(toError(cause));
        return false;
      } finally {
        setLoading(false);
      }
    },
    [client],
  );

  return { challengeId, loading, error, startEmail, verifyEmail, forgotPassword, resetPassword };
}

export function usePasskeys(client: KlockClient) {
  const [passkeys, setPasskeys] = useState<PasskeyInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const list = useCallback(async (): Promise<PasskeyInfo[]> => {
    setLoading(true);
    setError(null);
    try {
      const { data, response, error: err } = await client.GET('/auth/passkeys');
      if (!response.ok || !data) throw new Error(messageOf(err, 'Unable to list passkeys'));
      setPasskeys(data);
      return data;
    } catch (cause) {
      setError(toError(cause));
      return [];
    } finally {
      setLoading(false);
    }
  }, [client]);

  const remove = useCallback(
    async (id: string) => {
      setLoading(true);
      setError(null);
      try {
        const { response, error: err } = await client.DELETE('/auth/passkeys/{id}', {
          params: { path: { id } },
        });
        if (!response.ok) throw new Error(messageOf(err, 'Unable to delete passkey'));
        setPasskeys((prev) => prev.filter((item) => item.id !== id));
        return true;
      } catch (cause) {
        setError(toError(cause));
        return false;
      } finally {
        setLoading(false);
      }
    },
    [client],
  );

  const register = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, response, error: err } = await client.POST('/auth/passkeys/register/begin');
      if (!response.ok || !data) throw new Error(messageOf(err, 'Unable to start passkey registration'));
      const raw = (data.options as Record<string, unknown>).publicKey ?? data.options;
      const pk = raw as Record<string, unknown>;
      const user = pk.user as Record<string, unknown> | undefined;
      const excludeCredentials = decodeCredentialDescriptors(pk.excludeCredentials);
      const created = await navigator.credentials.create({
        publicKey: {
          ...(pk as unknown as PublicKeyCredentialCreationOptions),
          challenge: toBufferSource(pk.challenge),
          ...(user
            ? {
                user: {
                  ...(user as unknown as PublicKeyCredentialUserEntity),
                  id: toBufferSource(user.id),
                },
              }
            : {}),
          ...(excludeCredentials ? { excludeCredentials } : {}),
        },
      });
      if (!created) throw new Error('Passkey registration was cancelled');
      const finish = await client.POST('/auth/passkeys/register/finish', {
        body: {
          ceremonyId: data.ceremonyId,
          credential: serializeCredential(created as PublicKeyCredential),
        },
      });
      if (!finish.response.ok) throw new Error(messageOf(finish.error, 'Unable to register passkey'));
      return true;
    } catch (cause) {
      setError(toError(cause));
      return false;
    } finally {
      setLoading(false);
    }
  }, [client]);

  const signInWithPasskey = useCallback(
    async (email = '') => {
      setLoading(true);
      setError(null);
      try {
        const { data, response, error: err } = await client.POST('/auth/passkeys/login/begin', {
          body: { email },
        });
        if (!response.ok || !data) throw new Error(messageOf(err, 'Unable to start passkey sign-in'));
        const raw = (data.options as Record<string, unknown>).publicKey ?? data.options;
        const pk = raw as Record<string, unknown>;
        const allowCredentials = decodeCredentialDescriptors(pk.allowCredentials);
        const assertion = await navigator.credentials.get({
          publicKey: {
            ...(pk as unknown as PublicKeyCredentialRequestOptions),
            challenge: toBufferSource(pk.challenge),
            ...(allowCredentials ? { allowCredentials } : {}),
          },
        });
        if (!assertion) throw new Error('Passkey sign-in was cancelled');
        const finish = await client.POST('/auth/passkeys/login/finish', {
          body: {
            ceremonyId: data.ceremonyId,
            credential: serializeCredential(assertion as PublicKeyCredential),
          },
        });
        if (!finish.response.ok || !finish.data) {
          throw new Error(messageOf(finish.error, 'Unable to complete passkey sign-in'));
        }
        return finish.data;
      } catch (cause) {
        setError(toError(cause));
        return null;
      } finally {
        setLoading(false);
      }
    },
    [client],
  );

  return { passkeys, loading, error, list, remove, register, signIn: signInWithPasskey };
}

export function useMfa(client: KlockClient) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  async function run<T>(fn: () => Promise<T>): Promise<T | null> {
    setLoading(true);
    setError(null);
    try {
      return await fn();
    } catch (cause) {
      setError(toError(cause));
      return null;
    } finally {
      setLoading(false);
    }
  }

  return {
    loading,
    error,
    enrollTotp: useCallback(
      () =>
        run(async () => {
          const { data, response, error: err } = await client.POST('/auth/mfa/enroll');
          if (!response.ok || !data) throw new Error(messageOf(err, 'Unable to enroll TOTP MFA'));
          return data;
        }),
      [client],
    ),
    confirmTotp: useCallback(
      (code: string) =>
        run(async () => {
          const { data, response, error: err } = await client.POST('/auth/mfa/confirm', {
            body: { code },
          });
          if (!response.ok || !data) throw new Error(messageOf(err, 'Unable to confirm TOTP MFA'));
          return data;
        }),
      [client],
    ),
    verify: useCallback(
      (mfaTicket: string, code: string) =>
        run(async () => {
          const { data, response, error: err } = await client.POST('/auth/mfa/verify', {
            body: { mfaTicket, code },
          });
          if (!response.ok || !data) throw new Error(messageOf(err, 'Unable to verify MFA code'));
          return data;
        }),
      [client],
    ),
    disable: useCallback(
      (code: string) =>
        run(async () => {
          const { response, error: err } = await client.POST('/auth/mfa/disable', { body: { code } });
          if (!response.ok) throw new Error(messageOf(err, 'Unable to disable MFA'));
          return true;
        }),
      [client],
    ),
    regenerateBackupCodes: useCallback(
      (code: string) =>
        run(async () => {
          const { data, response, error: err } = await client.POST('/auth/mfa/backup-codes/regenerate', {
            body: { code },
          });
          if (!response.ok || !data) throw new Error(messageOf(err, 'Unable to regenerate backup codes'));
          return data;
        }),
      [client],
    ),
    enrollEmailOtp: useCallback(
      () =>
        run(async () => {
          const { response, error: err } = await client.POST('/auth/mfa/email-otp/enroll');
          if (!response.ok) throw new Error(messageOf(err, 'Unable to enroll email OTP'));
          return true;
        }),
      [client],
    ),
    verifyEmailOtp: useCallback(
      (code: string) =>
        run(async () => {
          const { data, response, error: err } = await client.POST('/auth/mfa/email-otp/verify', {
            body: { code },
          });
          if (!response.ok || !data) throw new Error(messageOf(err, 'Unable to verify email OTP'));
          return data;
        }),
      [client],
    ),
    disableEmailOtp: useCallback(
      () =>
        run(async () => {
          const { response, error: err } = await client.POST('/auth/mfa/email-otp/disable');
          if (!response.ok) throw new Error(messageOf(err, 'Unable to disable email OTP'));
          return true;
        }),
      [client],
    ),
  };
}

export function useProfile(client: KlockClient) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const update = useCallback(
    async (input: UpdateProfileInput) => {
      setLoading(true);
      setError(null);
      try {
        const patch = client.PATCH as (
          path: string,
          init: { body: UpdateProfileInput },
        ) => Promise<{ data?: Record<string, unknown>; response: Response; error?: unknown }>;
        const { data, response, error: err } = await patch('/auth/account/profile', { body: input });
        if (!response.ok || !data) throw new Error(messageOf(err, 'Unable to update profile'));
        return data;
      } catch (cause) {
        setError(toError(cause));
        return null;
      } finally {
        setLoading(false);
      }
    },
    [client],
  );

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      setLoading(true);
      setError(null);
      try {
        const { response, error: err } = await client.POST('/auth/password/change', {
          body: { currentPassword, newPassword },
        });
        if (!response.ok) throw new Error(messageOf(err, 'Unable to change password'));
        return true;
      } catch (cause) {
        setError(toError(cause));
        return false;
      } finally {
        setLoading(false);
      }
    },
    [client],
  );

  const requestEmailChange = useCallback(
    async (email: string) => {
      setLoading(true);
      setError(null);
      try {
        const { response, error: err } = await client.POST('/auth/email/change-request', {
          body: { email },
        });
        if (!response.ok) throw new Error(messageOf(err, 'Unable to request email change'));
        return true;
      } catch (cause) {
        setError(toError(cause));
        return false;
      } finally {
        setLoading(false);
      }
    },
    [client],
  );

  return { loading, error, update, changePassword, requestEmailChange };
}

export function useSessions(client: KlockClient) {
  const [sessions, setSessions] = useState<OwnSession[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const list = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, response, error: err } = await client.GET('/auth/sessions');
      if (!response.ok || !data) throw new Error(messageOf(err, 'Unable to list sessions'));
      setSessions(data);
      return data;
    } catch (cause) {
      setError(toError(cause));
      return [];
    } finally {
      setLoading(false);
    }
  }, [client]);

  const revoke = useCallback(
    async (id: string) => {
      setLoading(true);
      setError(null);
      try {
        const { response, error: err } = await client.DELETE('/auth/sessions/{id}', {
          params: { path: { id } },
        });
        if (!response.ok) throw new Error(messageOf(err, 'Unable to revoke session'));
        setSessions((prev) => prev.filter((item) => item.id !== id));
        return true;
      } catch (cause) {
        setError(toError(cause));
        return false;
      } finally {
        setLoading(false);
      }
    },
    [client],
  );

  return { sessions, loading, error, list, revoke };
}

export function useBrokers(client: KlockClient) {
  const [brokers, setBrokers] = useState<AuthBrokers | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, response, error: err } = await client.GET('/auth/brokers');
      if (!response.ok || !data) throw new Error(messageOf(err, 'Unable to load auth brokers'));
      setBrokers(data);
      return data;
    } catch (cause) {
      setError(toError(cause));
      return null;
    } finally {
      setLoading(false);
    }
  }, [client]);

  return { brokers, loading, error, load };
}

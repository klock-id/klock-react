import assert from 'node:assert/strict';
import test from 'node:test';
import {
  acceptOrganizationInvite,
  KlockProvider,
  Protect,
  SignedIn,
  SignedOut,
  signIn,
  signUp,
  usePasskeys,
} from '@klock-id/react';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createSession } from '../dist/session.js';

const account = {
  id: 'u1',
  email: 'ada@acme.example',
  tenant: 'acme',
  roles: ['admin'],
  permissions: ['users.read'],
  authTime: 1,
  amr: ['pwd'],
};

test('session signOut clears state and hits /auth/session/signout', async () => {
  const calls = [];
  const client = {
    async GET() {
      return { data: account, response: new Response(null, { status: 200 }) };
    },
    async POST(path) {
      calls.push(path);
      return { response: new Response(null, { status: 204 }) };
    },
  };

  const store = createSession(client, account);
  assert.equal(store.snapshot().user?.email, 'ada@acme.example');
  await store.signOut();
  assert.equal(store.snapshot().user, null);
  assert.deepEqual(calls, ['/auth/session/signout']);
});

test('signIn handles 202 mfaTicket, signUp extracts enrollment token, and acceptOrganizationInvite posts secret', async () => {
  const calls = [];
  const client = {
    async POST(path, init) {
      calls.push({ path, body: init?.body });
      if (path === '/auth/signin') {
        return { data: { mfaTicket: 'mfa-99' }, response: new Response(null, { status: 202 }) };
      }
      if (path === '/auth/signup') {
        return {
          response: new Response(null, {
            status: 202,
            headers: { 'X-Klock-Enrollment-Token': 'enroll-1' },
          }),
        };
      }
      return { response: new Response(null, { status: 204 }) };
    },
  };

  assert.deepEqual(await signIn(client, 'a@b.c', 'pw'), {
    status: 'mfa_required',
    mfaTicket: 'mfa-99',
  });
  assert.deepEqual(await signUp(client, 'a@b.c', 'pw'), { enrollmentToken: 'enroll-1' });
  await acceptOrganizationInvite(client, 'sec-1');
  assert.deepEqual(calls.at(-1), { path: '/auth/organization/accept', body: { secret: 'sec-1' } });
});

test('SignedIn, SignedOut, and Protect role/anyPermissions/allPermissions render accurately', () => {
  const render = (session, node) =>
    renderToStaticMarkup(h(KlockProvider, { client: {}, initialSession: session }, node));

  assert.equal(render(account, h(SignedIn, null, 'IN')), 'IN');
  assert.equal(render(null, h(SignedIn, null, 'IN')), '');
  assert.equal(render(null, h(SignedOut, null, 'OUT')), 'OUT');
  assert.equal(render(account, h(SignedOut, null, 'OUT')), '');

  assert.equal(render(account, h(Protect, { role: 'admin', fallback: 'NO' }, 'OK')), 'OK');
  assert.equal(render(account, h(Protect, { role: 'owner', fallback: 'NO' }, 'OK')), 'NO');
  assert.equal(
    render(account, h(Protect, { anyPermissions: ['billing.write', 'users.read'], fallback: 'NO' }, 'OK')),
    'OK',
  );
  assert.equal(
    render(account, h(Protect, { allPermissions: ['users.read', 'billing.write'], fallback: 'NO' }, 'OK')),
    'NO',
  );
  // Empty allPermissions / anyPermissions must fail closed (P2-13)
  assert.equal(render(account, h(Protect, { allPermissions: [], fallback: 'NO' }, 'OK')), 'NO');
  assert.equal(render(account, h(Protect, { anyPermissions: [], fallback: 'NO' }, 'OK')), 'NO');
  assert.equal(render(account, h(Protect, { allPermissions: ['users.read'], fallback: 'NO' }, 'OK')), 'OK');
});

test('usePasskeys converts base64url credential descriptor IDs to binary buffers (P2-40)', async () => {
  const challengeB64 = 'AQIDBA'; // [1, 2, 3, 4]
  const userIdB64 = 'BQYHCA'; // [5, 6, 7, 8]
  const excludeIdB64 = 'CQoLDA'; // [9, 10, 11, 12]
  const allowIdB64 = 'DQ4PEA'; // [13, 14, 15, 16]

  let capturedCreate = null;
  let capturedGet = null;
  const origNavigator = globalThis.navigator;
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      credentials: {
        async create(opts) {
          capturedCreate = opts;
          return {
            id: 'cred-1',
            rawId: new Uint8Array([1, 2]).buffer,
            type: 'public-key',
            response: {
              clientDataJSON: new Uint8Array([3]).buffer,
              attestationObject: new Uint8Array([4]).buffer,
            },
          };
        },
        async get(opts) {
          capturedGet = opts;
          return {
            id: 'cred-2',
            rawId: new Uint8Array([5, 6]).buffer,
            type: 'public-key',
            response: {
              clientDataJSON: new Uint8Array([7]).buffer,
              authenticatorData: new Uint8Array([8]).buffer,
              signature: new Uint8Array([9]).buffer,
            },
          };
        },
      },
    },
  });

  try {
    const client = {
      async POST(path) {
        if (path === '/auth/passkeys/register/begin') {
          return {
            response: new Response(null, { status: 200 }),
            data: {
              ceremonyId: 'c-reg',
              options: {
                publicKey: {
                  challenge: challengeB64,
                  user: { id: userIdB64, name: 'ada@acme.example', displayName: 'Ada' },
                  excludeCredentials: [{ type: 'public-key', id: excludeIdB64 }],
                },
              },
            },
          };
        }
        if (path === '/auth/passkeys/register/finish') {
          return { response: new Response(null, { status: 204 }) };
        }
        if (path === '/auth/passkeys/login/begin') {
          return {
            response: new Response(null, { status: 200 }),
            data: {
              ceremonyId: 'c-login',
              options: {
                publicKey: {
                  challenge: challengeB64,
                  allowCredentials: [{ type: 'public-key', id: allowIdB64 }],
                },
              },
            },
          };
        }
        if (path === '/auth/passkeys/login/finish') {
          return { response: new Response(null, { status: 200 }), data: { accessToken: 'tok' } };
        }
        throw new Error(`Unexpected path ${path}`);
      },
    };

    let hook = null;
    function Capture() {
      hook = usePasskeys(client);
      return null;
    }
    renderToStaticMarkup(h(Capture));

    assert.equal(await hook.register(), true);
    assert.ok(capturedCreate.publicKey.challenge instanceof Uint8Array);
    assert.deepEqual([...capturedCreate.publicKey.challenge], [1, 2, 3, 4]);
    assert.ok(capturedCreate.publicKey.user.id instanceof Uint8Array);
    assert.deepEqual([...capturedCreate.publicKey.user.id], [5, 6, 7, 8]);
    assert.ok(capturedCreate.publicKey.excludeCredentials[0].id instanceof Uint8Array);
    assert.deepEqual([...capturedCreate.publicKey.excludeCredentials[0].id], [9, 10, 11, 12]);

    const loginRes = await hook.signIn('ada@acme.example');
    assert.deepEqual(loginRes, { accessToken: 'tok' });
    assert.ok(capturedGet.publicKey.challenge instanceof Uint8Array);
    assert.deepEqual([...capturedGet.publicKey.challenge], [1, 2, 3, 4]);
    assert.ok(capturedGet.publicKey.allowCredentials[0].id instanceof Uint8Array);
    assert.deepEqual([...capturedGet.publicKey.allowCredentials[0].id], [13, 14, 15, 16]);
  } finally {
    if (origNavigator !== undefined) {
      Object.defineProperty(globalThis, 'navigator', { configurable: true, value: origNavigator });
    }
  }
});

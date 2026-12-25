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
});

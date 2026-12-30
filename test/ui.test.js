import assert from 'node:assert/strict';
import test from 'node:test';
import { KlockProvider } from '@klock-id/react';
import {
  buildBrokerStartUrl,
  defaultLocalization,
  ForgotPassword,
  KlockUIProvider,
  MfaChallenge,
  OrgSwitcher,
  resolveSafeAuthUrl,
  sanitizeCustomStyle,
  SignIn,
  SignUp,
  UserProfile,
} from '@klock-id/react/ui';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const account = {
  id: 'u1',
  email: 'ada@acme.example',
  tenant: 'acme',
  roles: ['admin'],
  permissions: ['users.read'],
  authTime: 1,
  amr: ['pwd'],
  orgId: 'org-1',
};

function renderUI(initialSession, node) {
  return renderToStaticMarkup(h(KlockProvider, { client: {}, initialSession }, node));
}

test('KlockUIProvider applies appearance variables, custom CSS, classNames, overrides, and localization', () => {
  const html = renderUI(
    null,
    h(
      KlockUIProvider,
      {
        appearance: {
          theme: 'dark',
          variables: { primary: '#ff3366', radius: '12px' },
          style: '[data-klock="button"] { text-transform: uppercase; }',
          classNames: { button: 'tw-btn', card: 'tw-card' },
        },
        localization: { signInTitle: 'Iniciar sesion', continueButton: 'Continuar' },
        components: {
          Header: ({ DefaultComponent, ...props }) =>
            h('div', { 'data-custom-header': 'yes' }, h(DefaultComponent, props)),
        },
      },
      h(SignIn),
    ),
  );

  assert.ok(html.includes('data-klock="container"'));
  assert.ok(html.includes('data-klock-theme="dark"'));
  assert.ok(html.includes('--klk-primary:#ff3366'));
  assert.ok(html.includes('--klk-radius:12px'));
  assert.ok(html.includes('[data-klock="button"] { text-transform: uppercase; }'));
  assert.ok(html.includes('tw-btn'));
  assert.ok(html.includes('tw-card'));
  assert.ok(html.includes('data-custom-header="yes"'));
  assert.ok(html.includes('Iniciar sesion'));
  assert.ok(html.includes('Continuar'));
});

test('all prebuilt UI components SSR-render cleanly with data-klock slots', () => {
  assert.equal(defaultLocalization.signInTitle, 'Sign in');
  assert.ok(renderUI(null, h(SignUp)).includes('data-klock="form"'));
  assert.ok(renderUI(null, h(ForgotPassword)).includes('Reset your password'));
  assert.ok(renderUI(null, h(MfaChallenge, { mfaTicket: 'mfa-1' })).includes('Verify your identity'));
  assert.ok(renderUI(account, h(UserProfile)).includes('ada@acme.example'));
  const orgHtml = renderUI(
    account,
    h(OrgSwitcher, {
      organizations: [
        { id: 'org-1', name: 'Acme' },
        { id: 'org-2', name: 'Beta' },
      ],
      appearance: { theme: 'dark' },
    }),
  );
  assert.ok(orgHtml.includes('data-klock="container"'));
  assert.ok(orgHtml.includes('data-klock-theme="dark"'));
  assert.ok(orgHtml.includes('data-klock-ui-base'));
  assert.ok(orgHtml.includes('data-klock="org-switcher"'));
  assert.ok(!orgHtml.includes('<div data-klock="card"'));
  assert.ok(orgHtml.includes('Acme'));
  // UserProfile renders passkeys section (P3-45)
  const profileHtml = renderUI(account, h(UserProfile));
  assert.ok(profileHtml.includes('data-klock="passkeys"'));
  assert.ok(profileHtml.includes('Passkeys'));
  assert.ok(profileHtml.includes('Add passkey'));
});

test('appearance.style rejects CSS injection payloads while keeping safe rules (P2-25)', () => {
  assert.equal(
    sanitizeCustomStyle('[data-klock="button"] { text-transform: uppercase; }'),
    '[data-klock="button"] { text-transform: uppercase; }',
  );
  const payloads = [
    '</style><script>alert(1)</script>',
    '</ style><script>alert(1)</script>',
    '@import url("https://evil.example/a.css");',
    '@\\69mport "https://evil.example/a.css";',
    'body { background: url(https://evil.example/x); }',
    'body { background: u/**/rl(https://evil.example/x); }',
    'div { width: expression(alert(1)); }',
  ];
  for (const payload of payloads) {
    assert.equal(sanitizeCustomStyle(payload), '', `expected payload to be rejected: ${payload}`);
    const html = renderUI(null, h(SignIn, { appearance: { style: payload } }));
    assert.ok(!html.includes('data-klock-ui-custom'), `unsafe style rendered for: ${payload}`);
  }
});

test('resolveSafeAuthUrl and buildBrokerStartUrl guard SSO redirects and honor client baseUrl/tenant (P2-14, P2-37)', () => {
  // Safe relative paths
  assert.equal(resolveSafeAuthUrl('/t/acme/auth/broker/okta/start'), '/t/acme/auth/broker/okta/start');
  // Unsafe protocols and protocol-relative URLs
  assert.equal(resolveSafeAuthUrl('javascript:alert(1)', 'https://auth.klock.id/t/acme'), null);
  assert.equal(resolveSafeAuthUrl('data:text/html,<script>', 'https://auth.klock.id/t/acme'), null);
  assert.equal(resolveSafeAuthUrl('//evil.example/phish', 'https://auth.klock.id/t/acme'), null);
  assert.equal(resolveSafeAuthUrl('/\\evil.example/phish', 'https://auth.klock.id/t/acme'), null);
  // Cross-origin vs matching client origin
  assert.equal(
    resolveSafeAuthUrl('https://evil.example/start', 'https://auth.klock.id/t/acme'),
    null,
  );
  assert.equal(
    resolveSafeAuthUrl('https://auth.klock.id/t/acme/auth/broker/okta/start', 'https://auth.klock.id/t/acme'),
    'https://auth.klock.id/t/acme/auth/broker/okta/start',
  );

  // Broker start URL honors client.baseUrl and client.tenant
  assert.equal(
    buildBrokerStartUrl({ baseUrl: 'https://auth.klock.id/t/acme/' }, 'google'),
    'https://auth.klock.id/t/acme/auth/broker/google/start',
  );
  assert.equal(
    buildBrokerStartUrl({ baseUrl: '/t/acme' }, 'google'),
    '/t/acme/auth/broker/google/start',
  );
  assert.equal(
    buildBrokerStartUrl({ tenant: 'acme' }, 'google'),
    '/t/acme/auth/broker/google/start',
  );
  assert.equal(buildBrokerStartUrl({}, 'google'), '/auth/broker/google/start');
});

test('OrgSwitcher renders safely with onError handler and disables unhandled rejections (P3-44)', () => {
  const fakeClient = {
    async POST() {
      return { response: { ok: false, statusText: 'Forbidden' }, error: { message: 'Org switch denied' } };
    },
    async GET() {
      return { data: account, response: { status: 200 } };
    },
  };
  const errors = [];
  const html = renderToStaticMarkup(
    h(
      KlockProvider,
      { client: fakeClient, initialSession: account },
      h(OrgSwitcher, {
        organizations: [
          { id: 'org-1', name: 'Acme' },
          { id: 'org-2', name: 'Beta' },
        ],
        onError: (err) => errors.push(err),
      }),
    ),
  );
  assert.ok(html.includes('Acme'));
  assert.ok(html.includes('Beta'));
  assert.deepEqual(errors, []);
});

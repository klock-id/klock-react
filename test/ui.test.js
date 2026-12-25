import assert from 'node:assert/strict';
import test from 'node:test';
import { KlockProvider } from '@klock-id/react';
import {
  defaultLocalization,
  ForgotPassword,
  KlockUIProvider,
  MfaChallenge,
  OrgSwitcher,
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
});

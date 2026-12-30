import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { KlockProvider, Protect, useUser, useOrganization, useAuth } from '@klock-id/react'
import { createSession } from '../dist/session.js'

const account = { email: 'member@example.test', permissions: ['reports.read'], orgId: 'alpha' }
const require = createRequire(import.meta.url)

test('CommonJS export exposes the provider', () => {
  assert.equal(typeof require('@klock-id/react').KlockProvider, 'function')
})

test('server rendering never shows a protected child while signed out or missing its grant', () => {
  function View() {
    const user = useUser(),
      { orgId } = useOrganization(),
      { isAuthenticated } = useAuth()
    return h(
      Protect,
      { permission: 'reports.read', fallback: 'Denied' },
      isAuthenticated ? `${user.email} · ${orgId}` : '',
    )
  }
  const render = (initialSession) =>
    renderToStaticMarkup(h(KlockProvider, { client: {}, initialSession }, h(View)))
  assert.equal(render(null), 'Denied')
  assert.equal(render({ ...account, permissions: ['reports.readAll'] }), 'Denied')
  assert.equal(render(account), 'member@example.test · alpha')
})

test('an organization switch clears stale grants and only publishes the latest session', async () => {
  let orgId = 'alpha'
  const client = {
    async POST(path, { body }) {
      assert.equal(path, '/auth/session/switch-org')
      orgId = body.orgId
      return { response: { ok: true } }
    },
    async GET(path) {
      assert.equal(path, '/auth/session/me')
      return { data: { ...account, orgId, permissions: [`${orgId}.read`] }, response: { status: 200 } }
    },
  }
  const store = createSession(client, account)
  const visible = []
  const unsubscribe = store.subscribe(() => visible.push(store.snapshot().user?.orgId))
  const first = store.switchOrganization('beta')
  const last = store.switchOrganization('gamma')
  assert.equal(store.snapshot().user, null)
  await Promise.all([first, last])
  unsubscribe()
  assert.deepEqual(visible, [undefined, 'gamma'])
  assert.deepEqual(store.snapshot().user.permissions, ['gamma.read'])
})

test('createSession establishes BroadcastChannel before listeners attach and validates tenant/origin (P2-33, P2-34)', async () => {
  const prevLocation = globalThis.location
  globalThis.location = new URL('https://app.example.test/dashboard')
  const sender = new BroadcastChannel('klock-session:acme')
  try {
    const store = createSession({ tenant: 'acme' }, { ...account, tenant: 'acme' })
    // No subscribe() called yet!

    // Mismatched tenant or origin must be ignored
    sender.postMessage({ type: 'signed_out' })
    sender.postMessage({ type: 'signed_out', tenant: 'other', origin: 'https://app.example.test' })
    sender.postMessage({ type: 'signed_out', tenant: 'acme', origin: 'https://evil.example.test' })
    await new Promise((resolve) => setTimeout(resolve, 25))
    assert.equal(store.snapshot().user?.email, 'member@example.test')

    // Valid tenant + origin clears session even before any subscriber attaches
    sender.postMessage({ type: 'signed_out', tenant: 'acme', origin: 'https://app.example.test' })
    await new Promise((resolve) => setTimeout(resolve, 25))
    assert.equal(store.snapshot().user, null)
  } finally {
    sender.close()
    if (prevLocation !== undefined) globalThis.location = prevLocation
    else delete globalThis.location
  }
})

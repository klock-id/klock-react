# @klock-id/react

React provider, hooks, and permission-gated UI for Klock. `@klock-id/react` builds on the `@klock-id/js` client and requires React 19 as a peer dependency.

## Install

```sh
pnpm add @klock-id/react @klock-id/js react
```

Create a client with the tenant-scoped issuer URL and pass it to `KlockProvider`; path-scoped issuers already identify the tenant, so no separate `tenant` option is needed:

```tsx
import { createKlockClient } from '@klock-id/js';
import { KlockProvider } from '@klock-id/react';

const client = createKlockClient({ baseUrl: 'https://auth.example.com/t/acme' });

export function App() {
  return <KlockProvider client={client}>{/* app */}</KlockProvider>;
}
```

Use `useAuth`, `useUser`, `useOrganization`, and `Protect` in the application. For custom-domain roots without a `/t/<tenant>` path, pass `tenant` to `createKlockClient`.

## Build and test

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm test
```

## License

Apache License 2.0. See [LICENSE](LICENSE).

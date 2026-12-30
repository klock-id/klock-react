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

Use `useAuth`, `useUser`, `useOrganization`, `usePermission`, `useRole`, `SignedIn`, `SignedOut`, and `<Protect>` in the application. `<Protect>` fails closed when given an empty `allPermissions`, `anyPermission`, or `roles` array. For custom-domain roots without a `/t/<tenant>` path, pass `tenant` to `createKlockClient`.

Auth flow hooks are also exported from `@klock-id/react`: `useSignIn`, `useSignUp`, `usePasswordless`, `useSmsPasswordless`, `useSsoDiscovery`, `usePasskeys`, `useMfa`, `useProfile`, `useSessions`, `useBrokers`, and `useAccountLinking`.

## Prebuilt UI Components (`@klock-id/react/ui`)

Import themeable, localized components from `@klock-id/react/ui`:

```tsx
import {
  ForgotPassword,
  KlockUIProvider,
  MfaChallenge,
  OrgSwitcher,
  SignIn,
  SignUp,
  UserProfile,
} from '@klock-id/react/ui';
```

Wrap components in `<KlockUIProvider>` to customize appearance tokens, localization strings, or slot overrides.

## Build and test

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm test
```

## License

Apache License 2.0. See [LICENSE](LICENSE).

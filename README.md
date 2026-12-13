# @klock-id/react

React provider, hooks, and permission-gated UI for Klock. `@klock-id/react` builds on the `@klock-id/js` client and requires React 19 as a peer dependency.

## Install

```sh
pnpm add @klock-id/react @klock-id/js react
```

Use `KlockProvider` to provide a Klock client, then use `useAuth`, `useUser`, `useOrganization`, and `Protect` in the application.

## Build and test

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm test
```

## License

Apache License 2.0. See [LICENSE](LICENSE).

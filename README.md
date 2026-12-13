# @klock/react

React provider, hooks, and permission-gated UI for Klock. `@klock/react` builds on the `@klock/js` client and requires React 19 as a peer dependency.

## Install

```sh
pnpm add @klock/react @klock/js react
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

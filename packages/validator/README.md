# Validator

Run locally against a deployed Shield/Core pair to check routing and CDN cache behavior. Requests are read-only unless you explicitly enable the disposable-tenant smoke test.

Configuration lives in `@platform/config` — see [packages/config/README.md](/packages/config/README.md).

## Usage

From the monorepo root or this package:

```bash
pnpm validate
pnpm validate:routing
pnpm validate:cache
```

See the [deployment prerequisites and opt-in write command](/docs/VALIDATION.md#routing).

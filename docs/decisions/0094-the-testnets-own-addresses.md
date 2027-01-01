# D94: The testnet has its own addresses beside openware.app

Status: accepted.

## Context

The testnet was hosted at openware.app as production would be. Mainnet needs those addresses, and the testnet keeps running next to it.

## Options considered

- **A second domain.** One more thing to buy and keep, for a site only testers open.
- **Names under testnet.openware.app**, such as `subnet.testnet.openware.app`. Cloudflare's free certificate covers one level under the zone, so these need a paid one.
- **Names with a dash**, such as `testnet-subnet.openware.app`.

## Decision

- openware.app and the names under it that the testnet used go to mainnet.
- The testnet has `testnet.openware.app`, `testnet-staging`, `testnet-subnet`, `testnet-coordinator` and `testnet-releases`, and its apps are at `<app>-testnet.openware.app`. A Worker route takes a wildcard only at the start of a host, so the app's name comes first.
- It has Workers, buckets, an accounts database and a download signing key of its own. Nothing done on the testnet reaches a user of openware.app.

## Consequences

- An account on openware.app does not exist on the testnet.
- A desktop app from the testnet takes its updates from the testnet only.
- One command deploys either from its hosting file. A change to the platform is deployed twice.

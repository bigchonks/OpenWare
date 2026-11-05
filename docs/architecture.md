# Architecture

How the systems fit together, who runs each one, and what happens to a contribution from a miner's laptop to a user's browser.

Parts marked **(Phase 6)** are planned and not built yet.

## Who runs what

Three groups run software. Nobody runs software on another group's machines.

| Group | Runs | Where |
|---|---|---|
| **Owner** (you) | Coordinator, indexer, releaser, Postgres, dashboard; the site and tools Workers | One server, plus Cloudflare for the Workers and R2 storage |
| **Validators** | Validator, harness sandbox containers, updater **(Phase 6)** | Each validator's own server (16 vCPU, 64 GB RAM) |
| **Miners** | `miner` CLI and their own coding tools | Each miner's own machine |

Everyone talks to the Bittensor chain. Users only talk to the Cloudflare-hosted site.

```mermaid
flowchart TB
    chain[("Bittensor chain<br/>commitments, reveals, weights")]

    subgraph miner["Miner machine (each miner)"]
        cli["miner CLI"]
    end

    subgraph owner["Owner server (you)"]
        coord["Coordinator<br/>round clock, uploads, screener,<br/>ledger, merge queues, API"]
        indexer["Indexer<br/>reads chain events"]
        releaser["Releaser<br/>builds main, publishes staging"]
        db[("Postgres")]
        repo[("Git repo: main")]
        dash["Owner dashboard"]
    end

    subgraph val["Validator server (each validator)"]
        validator["Validator"]
        sandbox["Harness sandbox containers<br/>run submitted code, no network"]
        updater["Updater (Phase 6)<br/>installs signed images"]
    end

    subgraph cf["Cloudflare (owner account)"]
        r2[("R2 bucket<br/>blobs, tool builds, releases")]
        site["Site Worker<br/>shell, release manifest"]
        tools["Tools Worker<br/>one origin per tool"]
    end

    users(["Users' browsers"])
    model(["Pinned model endpoint"])

    cli -- "sealed upload" --> coord
    cli -- "timelocked commitment" --> chain
    chain -- "reveals, registrations" --> indexer
    indexer --> db
    coord --> db
    coord -- "blobs" --> r2
    coord -- "merge" --> repo
    dash --> coord
    validator -- "fetch tasks, post signed reports" --> coord
    validator -- "check reveals, set weights" --> chain
    validator --> sandbox
    sandbox -- "budgeted proxy" --> model
    updater -. "replaces validator image" .-> validator
    repo --> releaser
    releaser -- "upload builds, publish staging" --> site
    site --> r2
    tools --> r2
    users --> site
    users --> tools
```

## The programs

**Coordinator** (owner). The central service. It runs the round clock, accepts sealed uploads, runs the cheap screener, publishes evaluation tasks, collects validators' score reports, writes the consensus to the public signed ledger, and runs one merge queue per project. It is the only program that pushes to main. It cannot read submissions before a round closes, because the chain timelock holds the keys. It cannot fake scores either: validators recompute everything that affects rewards and check every ledger entry against the chain and their own reports.

**Indexer** (owner). Follows the chain and copies commitments, reveals, registrations and burn events into the coordinator's Postgres database.

**Releaser** (owner). Watches main. After each merge, it builds the changed tools in the same sandbox image the harness uses, uploads them to R2 through the site Worker, and points staging at the new builds.

**Site and tools Workers** (owner, on Cloudflare). The site Worker serves the shell and the current release manifest, and promotes staging to production on a schedule. The tools Worker serves each tool on its own origin, so tool code cannot touch the shell or other tools.

**Dashboard** (owner). Reads the coordinator's admin API: merges ranked by risk, round results, releases, emergency controls.

**Validator** (each validator). Fetches each round's tasks, checks them against the chain's reveal, runs the harness on each submission in sandbox containers, posts signed score reports, verifies the ledger and sets weights on the chain. Weights decide each miner's emission.

**Miner CLI** (each miner). Reads open criteria, runs the whole harness locally (`miner check`), seals and uploads submissions, and writes the commitment to the chain.

## A round

```mermaid
sequenceDiagram
    autonumber
    participant M as Miner
    participant C as Coordinator (owner)
    participant Ch as Chain
    participant V as Validators
    participant R as Releaser (owner)

    C->>C: Open round N
    M->>C: Upload sealed blob (encrypted)
    M->>Ch: Commit timelocked keys
    Note over Ch: Round closes, chain reveals keys
    Ch-->>C: Indexer records reveal
    C->>C: Check seals, run screener
    C->>V: Publish evaluation tasks
    V->>Ch: Check task matches reveal
    V->>V: Run harness in sandbox
    V->>C: Signed score reports
    C->>C: Write consensus to ledger
    C->>C: Merge queue: merge best passing submission into main
    V->>C: Read and verify ledger
    V->>Ch: Set weights
    R->>R: Build main, publish to staging
```

## From merge to users

```mermaid
flowchart LR
    merge["Merge to main<br/>(coordinator)"] --> build["Releaser builds<br/>changed tools"]
    build --> stage["Staging release<br/>no manual step"]
    stage -- "owner-set schedule" --> prod["Production release"]
    prod -- "rollback, one step" --> prev["Earlier release"]
```

## Signed updates (Phase 6)

Validators run code the owner writes: the validator program and the harness. When that code changes, for example when scoring changes and `weights_version` is bumped, every validator must switch to the new version together, or they score differently and disagree on weights.

The **updater** is what makes that automatic. It is a small program that **each validator runs on their own server**, next to their validator container. The owner does not run it and cannot reach into a validator's server. It works like this:

1. The owner builds a new validator image, pushes it to a public registry, and signs a release record: the image digest (a hash that names exactly one image) and the `weights_version`.
2. The coordinator publishes the current signed release record.
3. Each validator's updater polls it, checks the signature against the owner's public key, pulls the image by that exact digest, and restarts the validator container on it.
4. A validator still on an old `weights_version` stops setting weights until it updates.

The signature is what makes this safe. A validator's updater only installs images the owner signed, so a compromised registry or a man-in-the-middle cannot push code onto validator machines.

"Watchtower" is the name of a common open-source tool that does steps 3 and part of 4 for any Docker container: it notices a new image and restarts the container. It does not check signatures, so on its own it would install whatever the registry serves. The plan's "watchtower" means this role, whichever program fills it.

The owner's own services (coordinator, indexer, releaser) do not need the updater: the owner deploys them directly.

## Where each part lives in the repository

| Part | Code | Guide |
|---|---|---|
| Coordinator, indexer, validator, releaser, miner CLI | `subnet/` | [subnet.md](subnet.md) |
| Harness and sandbox | `subnet/harness/` | [harness.md](harness.md) |
| Site and tools Workers | `services/platform/` | [platform.md](platform.md) |
| Shell | `apps/shell/` | [platform.md](platform.md) |
| Dashboard | `apps/dashboard/` | [README](../apps/dashboard/README.md) |
| Scoring and weights | `subnet/shared/`, `product/scoring.yaml` | [scoring.md](scoring.md), [incentives.md](incentives.md) |

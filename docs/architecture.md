# Architecture

How the systems fit together, who runs each one, and what happens to a contribution from a miner's laptop to a user's browser.

## Two separate systems

- **The platform** is the product: the shell, the tools users open and the accounts behind them. It reads the current release from storage and serves it. It has no controls and knows nothing about how the tools are made.
- **The development side** is the subnet and the owner's tooling: miners, validators, the coordinator, the releaser, the release service and the subnet site. It decides what changes, merges it, builds it and publishes releases.

The only thing they share is the releases bucket: the development side writes releases into it, and the platform reads them. If the development side stopped, the platform would keep serving its current releases unchanged ([D31](decisions/0031-platform-and-development.md)).

## Who runs what

Three groups run software. Nobody runs software on another group's machines.

| Group | Runs | Where |
|---|---|---|
| **Owner** | Coordinator, indexer, releaser, Postgres; the release service and the platform's Workers, including accounts; the subnet site | One server with Docker, plus Cloudflare for the Workers, R2 storage, Hyperdrive, Analytics Engine and static hosting, Neon for the accounts database and Hippius for user files |
| **Validators** | Validator, harness sandbox containers, updater | Each validator's own server (16 vCPU, 32 GB RAM) |
| **Miners** | The default miner, or the `miner` CLI with their own coding tools | Each miner's own machine |

Miners, validators and the coordinator talk to the Bittensor chain. Users only talk to the platform.

```mermaid
flowchart TB
    chain[("Bittensor chain<br/>commitments, reveals, weights,<br/>subnet owner hotkey")]

    subgraph development["Development side"]
        subgraph miner["Miner machine (each miner)"]
            cli["miner CLI"]
        end

        subgraph owner["Owner server"]
            coord["Coordinator<br/>rounds, uploads, screener, ledger,<br/>merge queues, winner check, security reviews, image releases"]
            indexer["Indexer"]
            db[("Postgres")]
            repo[("main.git")]
            releaser["Releaser<br/>builds each merge"]
        end

        subgraph val["Validator server (each validator)"]
            validator["Validator"]
            sandbox["Sandbox containers<br/>run submitted code, no network"]
            updater["Updater<br/>installs owner-signed images"]
        end

        public[("Public repository")]
        blobs[("Blob bucket (R2)")]
        releases_service["Release service<br/>(Cloudflare Worker)"]
        site["Subnet site<br/>public pages, owner page"]
        model(["Audit model"])
    end

    bucket[("Releases bucket (R2)")]

    subgraph platform["Platform (the product)"]
        shell_worker["Site Worker<br/>shell, current release"]
        tools_worker["Tools Worker<br/>one origin per tool"]
        accounts_worker["Accounts Worker<br/>sign-in, credits, cloud files, usage events"]
    end

    users(["Users' browsers"])

    cli -- "sealed upload" --> coord
    cli -- "timelocked commitment" --> chain
    chain -- "reveals, registrations" --> indexer
    indexer --> db
    coord --> db
    coord -- "sealed blobs" --> blobs
    coord -- "merges" --> repo
    repo -- "mirror" --> public
    coord -- "security reviews" --> model
    validator -- "tasks, signed reports" --> coord
    validator -- "reveals, weights" --> chain
    validator -- "mirror" --> public
    validator --> sandbox
    updater -- "signed release" --> coord
    updater -- "owner hotkey" --> chain
    updater -. "recreates" .-> validator
    releaser -- "reads main" --> repo
    releaser -- "builds, staging" --> releases_service
    site --> coord
    site --> releases_service
    releases_service -- "writes" --> bucket
    shell_worker -- "reads" --> bucket
    tools_worker -- "reads" --> bucket
    shell_worker -- "/api/" --> accounts_worker
    users --> shell_worker
    users --> tools_worker
```

## The programs

**Coordinator** (owner). The central service of the subnet. It runs the round clock, accepts sealed uploads, looks whether each change applies, publishes evaluation tasks, collects validators' score reports, writes the consensus to the public signed ledger, and runs one merge queue per project. Before a round's winner merges, the queue runs the winner check on it: the tool's interface is used in three browsers, in a sandbox container. It is the only program that merges into main, and it mirrors main to the public repository. The winner check ends with an AI security review of the change, and the coordinator reviews each changed tool again before its build goes to production. It also publishes the owner's signed image releases. It cannot read submissions before a round closes, because the chain timelock holds the keys. It cannot fake scores either: validators recompute everything that affects rewards and check every ledger entry against the chain and their own reports.

**Indexer** (owner). Follows the chain and copies commitments, reveals and registrations into the coordinator's Postgres database.

**Validator** (each validator). Fetches each round's tasks, checks them against the chain's reveal, runs the harness on each submission in sandbox containers, posts signed score reports, verifies the ledger and sets weights on the chain. The harness decides with code: gates, the owner's validation tests and benchmarks. No validator uses a model. Weights decide each miner's emission.

**Updater** (each validator). Keeps the validator on the newest image the subnet owner signed. See [Signed updates](#signed-updates).

**Miner CLI** (each miner). Lists open tasks, runs the whole harness locally (`miner check`), seals and uploads submissions, and writes the commitment to the chain.

**Default miner** (each miner who wants it). Has an AI write changes, runs the validators' checks on them and submits what passes, through the same code as `miner submit` ([guide](guides/default-miner.md)). Miners are free to use anything else.

**Releaser** (owner). Watches main. After each merge, it builds the changed tools in the same sandbox image the harness uses and publishes them to staging through the release service.

**Release service** (owner, on Cloudflare). The only writer of the releases bucket. It stores builds, publishes staging, promotes staging to production on the owner's schedule, rolls back and turns tools off.

**Subnet site** (owner, static hosting). Public pages for the ledger, rounds, spec state, scores and guides, and the owner page: merges ranked by risk, security reviews, the AI model, emergency controls and release controls.

**Site and tools Workers** (owner, on Cloudflare). The platform. The site Worker serves the shell and the current release; the tools Worker serves each tool on its own origin, so tool code cannot touch the shell or other tools. Both only read the releases bucket. The site Worker also forwards `/api/` to the accounts Worker.

**Openware app** (owner, on each user's computer). A launcher that installs, updates and removes apps and starts each in its own window. Its assistant works in those windows. The program serves its screens, a page of the shell, from its own file, and installs only downloads the owner signed ([D56](decisions/0056-openware-app.md), [D75](decisions/0075-the-openware-app-is-a-launcher.md)). A user signs in to it with their account, through the browser, and the installed browser apps use that session. It works signed out too ([D61](decisions/0061-openware-app-sign-in.md)).

**Desktop window** (owner, on each user's computer). The program every browser app's desktop version is made from. A download is the program with the built shell and the app after it in the same file. It serves both to its own window with the system's web engine, kept apart as in a browser, so the app runs without a connection. With a connection it passes account requests on to the website, signs in through the user's browser and installs updates ([D62](decisions/0062-desktop-windows-for-browser-apps.md)).

**Accounts Worker** (owner, on Cloudflare). Part of the platform. It signs users in with Google or an email address and password, holds their sessions, monthly credits and cloud files, and records usage events. See [Inside the platform](#inside-the-platform).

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
    C->>C: Check seals, and that each change applies
    C->>V: Publish evaluation tasks
    V->>Ch: Check task matches reveal
    V->>V: Highest claim first, until nothing left can win: gates, validation tests, benchmarks
    V->>C: Signed score reports
    C->>C: Write consensus to ledger
    C->>C: Merge queue: gates and winner check on the best submission
    C->>C: Merge it into main, or try the next best
    C->>C: Audit the merged diff (never blocks)
    V->>C: Read and verify ledger
    V->>Ch: Set weights
    R->>R: Build main, publish to staging
```

## From merge to users

```mermaid
flowchart LR
    merge["Merge to main<br/>(coordinator)"] --> build["Releaser builds<br/>changed tools"]
    build --> stage["Release service:<br/>staging release"]
    stage -- "owner-set schedule" --> prod["Production release"]
    prod -- "rollback, one step" --> prev["Earlier release"]
    prod -. "read by" .-> platform["Platform serves it"]
```

## Inside the platform

```mermaid
flowchart LR
    browser(["User's browser"])

    subgraph shell_origin["Shell origin"]
        site["Site Worker<br/>shell, current release"]
        accounts["Accounts Worker<br/>/api/: sign-in, sessions,<br/>credits, cloud files, usage events"]
    end

    subgraph tool_origins["Tool origins"]
        tools["Tools Worker<br/>one origin per tool"]
    end

    releases[("Releases bucket (R2)")]
    postgres[("Postgres (Neon)<br/>through Hyperdrive")]
    user_files[("User files bucket (Hippius),<br/>encrypted")]
    analytics[("Analytics Engine")]

    browser -- "pages, /api/" --> site
    browser -- "tool frames" --> tools
    site -- "/api/, service binding" --> accounts
    accounts -. "current release" .-> site
    site -- "reads" --> releases
    tools -- "reads" --> releases
    accounts --> postgres
    accounts --> user_files
    accounts -- "usage events" --> analytics
```

- **Two kinds of origin.** The site Worker serves the shell origin. The tools Worker serves every tool origin. A tool frame can reach only its own origin, and talks to the shell through the bridge.
- **Accounts behind the shell.** Browsers never call the accounts Worker directly. The site Worker forwards `/api/` on the shell origin to it through a service binding, so the session cookie belongs to the shell's origin and tools never see it. Tools get the signed-in user and cloud files only through the bridge, which the shell answers by calling `/api/` ([D35](decisions/0035-passkey-accounts.md)).
- **Sign-in in our own Worker.** Email with a password and Google sign in to the same account, with no hosted sign-in service. Email goes out through Cloudflare Email Sending, and each way is offered only when its credentials are set ([D60](decisions/0060-email-password-google-sign-in.md), [D74](decisions/0074-accounts-without-passkeys.md)).
- **Postgres through Hyperdrive.** Accounts, password hashes, Google identities, sessions, used credits and the details of each cloud file live in serverless Postgres, Neon, which the Worker reaches through Cloudflare Hyperdrive. Local development and tests use Postgres in Docker through the same binding ([D36](decisions/0036-serverless-postgres.md)).
- **User files on Hippius.** The accounts Worker encrypts cloud files and saved work and keeps them in an S3 bucket on Hippius ([D83](decisions/0083-user-files-on-hippius.md)). What the owner sets is in an R2 bucket, `openware-owner-settings`.
- **Usage events in Analytics Engine.** Events from `telemetry.event` go to Workers Analytics Engine, without cookies, IP addresses or user ids ([D38](decisions/0038-analytics-engine.md)).
- **Releases stay read-only.** The accounts Worker asks the site Worker for the current release, to check that a tool declares an event. It never touches the releases bucket, so the release service stays its only writer.

## Tasks

The owner writes every task in `product/spec/<project>.yaml`: features with acceptance criteria, and bugs, each naming its feature and severity ([D32](decisions/0032-bugs-in-the-spec.md)). Miners choose which open tasks to work on. Validators never choose tasks; they only check submissions against them. The AI security review can stop a merge or hold a tool back from production, but it never adds tasks itself ([D66](decisions/0066-ai-security-review-in-the-owner-checks.md)).

## Signed updates

Validators run code the owner writes: the validator program and the harness. When that code changes, for example when scoring changes and `weights_version` is bumped, every validator must switch to the new version together, or they score differently and disagree on weights ([D33](decisions/0033-signed-image-updates.md)).

The **updater** makes that automatic. **Each validator runs it on their own server**, next to the validator container. The owner does not run it and cannot reach into a validator's server.

1. The owner builds a new image, pushes it to a public registry, and signs a release: the image digest (a hash that names exactly one image), the `weights_version` and a timestamp, signed with the subnet owner hotkey.
2. The coordinator publishes the newest signed release at `/v1/image`.
3. Each updater checks the signature against the owner hotkey it reads from the chain, refuses anything older than the release it runs, pulls the image by that exact digest, recreates the validator container on it and removes the older images.
4. A validator still on an old `weights_version` cannot set weights: the chain refuses them.

A validator's updater only installs images the owner signed, so a compromised registry or coordinator cannot run code on validators' servers. The owner's own services run the same signed digest.

## Where each part lives in the repository

| Part | Side | Code | Guide |
|---|---|---|---|
| Coordinator, indexer, validator, updater, releaser, miner CLI | Development | `subnet/` | [subnet.md](subnet.md) |
| Deployments for the owner and validators | Development | `subnet/deploy/` | [operations](guides/operations.md), [validator](guides/validator.md) |
| Harness and sandbox | Development | `subnet/harness/` | [harness.md](harness.md) |
| Release service | Development | `services/releases/` | [platform.md](platform.md) |
| Subnet site | Development | `apps/subnet-site/` | [README](../apps/subnet-site/README.md) |
| Site and tools Workers | Platform | `services/platform/` | [platform.md](platform.md) |
| Accounts Worker | Platform | `services/accounts/` | [platform.md](platform.md#accounts) |
| Shell | Platform | `apps/shell/` | [platform.md](platform.md) |
| Openware app | Platform | `apps/desktop/` | [README](../apps/desktop/README.md) |
| Desktop window | Platform | `apps/window/` | [README](../apps/window/README.md) |
| Tools | Platform, written by miners | `tools/` | [miner guide](guides/miner.md) |
| Scoring and weights | Development | `subnet/shared/`, `product/scoring.yaml` | [scoring.md](scoring.md), [incentives.md](incentives.md) |

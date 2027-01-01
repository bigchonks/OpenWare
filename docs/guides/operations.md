# Operations guide

How the owner runs the subnet in public: the coordinator and indexer, signed images for validators, the release service and the subnet site. [docs/architecture.md](../architecture.md) shows who runs what.

## What the owner runs

| Part | Where | From |
|---|---|---|
| Coordinator, indexer, Postgres | One server with Docker | [`subnet/deploy/owner`](../../subnet/deploy/owner) |
| Submission blobs and backups | An S3-compatible bucket, such as Hippius or Cloudflare R2 | |
| Images | A public container registry, such as `registry.hippius.com` | [`subnet/Dockerfile`](../../subnet/Dockerfile) |
| Releaser | The same server, with the `releases` profile | [`subnet/deploy/owner`](../../subnet/deploy/owner) |
| Platform, release service, subnet site | Cloudflare Workers, deployed by one command ([platform.md](../platform.md#hosting)) | [`services/releases/src/hosting`](../../services/releases/src/hosting) |

The testnet runs this way: the platform on Cloudflare at testnet.openware.app, the owner services and a validator on one server, and the image, blobs and backups on Hippius.

The coordinator needs Docker access: its merge queue runs the harness. The merge queue also runs the winner check, which serves a round's winner in the sandbox and uses its interface in Chromium, Firefox and WebKit and on a phone before it merges ([validation.md](../validation.md#the-winner-check)). One winner takes 13 to 17 minutes on 4 cores for the largest apps. A server with 12 cores and 48 GB checks three at once: 12 winners took it 47 minutes. The next round waits for them ([D93](../decisions/0093-rounds-follow-testing.md)).

## Keys

- **Subnet owner hotkey.** Signs image releases. Validators read it from the chain, so nothing else needs to be published. Keep it off the server; signing happens on the owner's machine.
- **Coordinator hotkey.** Signs the ledger and receives signed uploads and reports. It lives on the server, in `OPENWARE_WALLET_DIR`, with the wallet's `coldkeypub.txt`; no coldkey is read there, so keep the coldkey off the server. It can be the owner hotkey, but a separate hotkey limits what a compromised server can sign. Only the coordinator container sees the wallets.
- **Admin token.** A long random string in `OPENWARE_ADMIN_TOKEN`, for the subnet site's owner page, publishing image releases and owner merges. The server's `.env` holds it for the coordinator; the commands that send it (`openware-updater publish`, `miner merge`) read it from `subnet/.env.local` on the owner's machine.
- **Release token.** The release service's `ADMIN_TOKEN` secret, used by the releaser and the subnet site's release controls.

## 1. Subnet

Register the subnet with the owner coldkey, activate it and set the hyperparameters in [`product/chain.yaml`](../../product/chain.yaml). Check the balance and the registration price first:

```sh
cd subnet
uv run openware-subnet status --network finney --wallet-name owner --wallet-hotkey owner
uv run openware-subnet setup --network finney --wallet-name owner --wallet-hotkey owner --max-cost <TAO>
```

The `--wallet-hotkey` becomes the subnet owner hotkey. `setup` refuses to register when the price is above `--max-cost` or the coldkey cannot pay it, and it registers only when the coldkey owns no subnet yet, so running it again is safe. It prints `OPENWARE_NETUID` for the `.env` files. Owner changes to a hyperparameter are limited to one per two tempos and refused near the end of each tempo; when the chain refuses one, `setup` says so, and running it again later finishes the job. `--validator-hotkey <hotkey>` also registers a hotkey from the same wallet and stakes `--validator-stake` TAO to it, which helps on testnet. Registering a hotkey has a price of its own, which moves with demand and which `status` shows: `setup` registers the hotkey only when that price is at most `--max-validator-cost` (0.1 TAO unless you say otherwise) and the coldkey can pay it together with the stake. Use `--network test` for testnet.

To change a hyperparameter later, edit `product/chain.yaml` and run `setup` again. `status` lists every value on the chain that differs from the file. `status` only reads the chain and needs no coldkey password; `setup` signs with the owner coldkey and asks for it.

## 2. Blob bucket

Create a bucket for submission blobs and one for backups, and an access key that can read and write both.

- **Hippius.** At https://console.hippius.com, open **Object Storage → Buckets** and click **+ Create Bucket** for each. Then click **Manage**, **Sub Tokens** and **+ New Token**, with **Object Read & Write** on both buckets. The endpoint is `s3.hippius.com` and the region is `decentralized`.
- **Cloudflare R2.** Create the buckets in the Cloudflare dashboard, then an R2 API token with Object Read and Write on them. The endpoint is `<account id>.r2.cloudflarestorage.com` and the region is `auto`.

## 3. Image

From the repository root, build the image, push it, and read its digest. `<registry>` is the registry and the account the image goes to, such as `ghcr.io/owner`, and `<version>` is a tag for this build:

<!-- test: owner-image -->
```sh
docker build --tag <registry>/openware-subnet:<version> subnet
docker push <registry>/openware-subnet:<version>
docker inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' <registry>/openware-subnet:<version> | grep "^<registry>/openware-subnet@" > image.txt
```

`image.txt` now holds the image pinned by digest, such as `ghcr.io/owner/openware-subnet@sha256:...`. Everything runs that exact image.

On Hippius, `<registry>` is `registry.hippius.com/<namespace>`, where the namespace is the one created under **Hub** at https://console.hippius.com. Log in with an Object Storage master token, written as `<access key id>:<secret key>`, on standard input: `docker login registry.hippius.com -u hippius --password-stdin`. A new image repository starts private. Make it public once, so validators pull it without a login, with the same token as a bearer token: `PUT https://hub.hippius.com/api/images/<namespace>/openware-subnet/settings` with the body `{"private": false}`.

## 4. Coordinator and indexer

On the server, copy `subnet/deploy/owner` to a directory, copy `.env.example` to `.env` there, and fill in every value. Docker Compose reads that file, so nothing has to be set in the console. The AI model of the security reviews is set later on the owner page, under AI model ([subnet.md](../subnet.md#the-ai-model)). No validation or screening uses a model, and validators and miners need none. Set `OPENWARE_IMAGE` to the digest in `image.txt`. Then create the repository the coordinator merges into, and start the services. In the commands, `<deployment directory>` is the directory you copied to, `<data directory>` is the path you gave `OPENWARE_DATA_DIR`, and `<repository URL>` is the repository whose main the subnet starts from:

<!-- test: owner-start -->
```sh
mkdir -p <data directory>
git clone --bare <repository URL> <data directory>/main.git
cd <deployment directory>
docker compose up --detach
```

The coordinator migrates the database on start. Check it, on port 8000 or the port you gave `OPENWARE_COORDINATOR_PORT`:

```sh
curl http://127.0.0.1:8000/v1/info
```

The coordinator listens on 127.0.0.1 only. Put it behind HTTPS, for example a Cloudflare Tunnel or a reverse proxy on the same host, and publish its URL to miners and validators.

`main.git` is the only place main changes: the coordinator merges and reverts there, and the owner pushes spec changes there, for example `git push <server>:<OPENWARE_DATA_DIR>/main.git main`. With `OPENWARE_PUBLIC_REMOTE` set to the public repository's git URL, including credentials that may push, or to its SSH address with a deploy key that may write mounted at `/root/.ssh` in the coordinator's container, the coordinator pushes main there within seconds of each change. It only fast-forwards, so a public main that moved on its own is logged, never overwritten. Validators and miners read the public repository.

Postgres keeps its data in the `postgres` Docker volume. See [Backups](#backups) for the daily copy.

## 5. Sign and publish the image

On the owner's machine, with the owner wallet, sign the digest and publish the signed release to the coordinator:

<!-- test: owner-sign -->
```sh
cd subnet
uv run openware-updater sign "$(cat ../image.txt)" > ../release.json
uv run openware-updater publish ../release.json
```

`sign` reads the owner wallet from `OPENWARE_OWNER_WALLET_NAME`, `OPENWARE_OWNER_WALLET_HOTKEY` and `OPENWARE_OWNER_WALLET_PATH` (or `OPENWARE_OWNER_DEV_URI` on a local chain), and `publish` reads `OPENWARE_COORDINATOR_URL` and `OPENWARE_ADMIN_TOKEN`. Put them in `subnet/.env.local` on the owner's machine, which git ignores; `openware-updater` reads that file on start, so the admin token never has to be typed into a console. `sign` uses the owner hotkey only and does not unlock the coldkey. The coordinator refuses a release that the subnet owner hotkey did not sign, or that is not newer than the last one.

Every validator's updater moves to the new digest within a minute. Point the owner services at the same digest by changing `OPENWARE_IMAGE` in the server's `.env` and running `docker compose up --detach` again.

When scoring code changes, bump `WEIGHTS_VERSION` in `subnet/shared/src/openware_shared/incentives.py`, sign the new image with that version (`--weights-version`), and once validators have updated, raise the subnet's `weights_version` hyperparameter on the chain. The chain then refuses weights from older validators.

## 6. Release service and releaser

The release service is the only writer of the releases bucket. The platform's Workers only read it. The Cloudflare deploy ([platform.md](../platform.md#hosting)) creates the bucket, deploys the service on the hosting file's `release_host`, allows the subnet site's origin and sets `ADMIN_TOKEN` from the file given as `--release-token-file`, which holds a long random string.

The service also signs every desktop download. Make its key once, where nothing keeps it, and give it to the deploy, which stores it as the service's secret; then destroy the file:

```sh
umask 077
openssl genpkey -algorithm ed25519 -out /dev/shm/update-key.pem
node services/releases/src/hosting/deploy.ts <the usual options> --only releases --skip-build \
  --signing-key-file /dev/shm/update-key.pem
shred -u /dev/shm/update-key.pem
```

Every installed desktop app checks updates against the public half, so a new key means installing every app again. For the releaser to package desktop apps, add `OPENWARE_DOWNLOADS=true`, `OPENWARE_UPDATE_STABLE=<production shell origin>` and `OPENWARE_UPDATE_PREVIEW=<staging shell origin>` to the server's `.env`.

Set `OPENWARE_RELEASE_API` to the service's URL and `OPENWARE_RELEASE_TOKEN` to its `ADMIN_TOKEN` in the server's `.env`, then start the releaser:

```sh
docker compose --profile releases up --detach
```

The Openware app, the desktop program that installs every desktop app, is packaged and published by hand after a change to it ([platform.md](../platform.md#the-openware-app)):

```sh
scripts/openware-package.sh --environments <environments.json> --public-key <public key>
pnpm --filter @openware/releases publish:local --only openware --api <release service URL> --token <ADMIN_TOKEN>
```

The public key is what `GET <release service URL>/admin/signing-key` answers. Publishing has the release service sign the downloads ([platform.md](../platform.md#signing)). It reaches production with the next promotion. The releaser builds only main's tools, so each staging release it makes keeps the Openware app's entry from the one before.

The releaser builds every new commit on main and publishes changed tools to staging. Promotion, rollback, the schedule and turned-off tools are on the subnet site's owner page. See [docs/platform.md](../platform.md).

## 7. Subnet site

Write the public URLs to `apps/subnet-site/.env.production.local`, which git ignores and only a production build reads:

```
VITE_COORDINATOR_URL=https://coordinator.example
VITE_RELEASE_URL=https://releases.example
VITE_REPOSITORY_URL=https://github.com/owner/repository
```

Build the site, then upload `apps/subnet-site/dist` to any static host:

```sh
pnpm --filter @openware/subnet-site build
```

The Cloudflare deploy does both for the hosting file's `subnet_site`: it builds the site with the coordinator address the file names and the release service's address, and serves it from a Worker that holds only the static files (`apps/subnet-site/wrangler.jsonc`).

The site's public pages read the coordinator's public API. The owner page is at `/#/owner`, which the navigation does not list. Sign in with the admin token (`OPENWARE_ADMIN_TOKEN`); the coordinator adds the release service's token from its `OPENWARE_RELEASE_TOKEN`, so both have to be set there.

## Backups

`openware-coordinator backup` reads a Postgres dump on standard input and stores it in `OPENWARE_BACKUP_BUCKET` as `postgres/<date>.sql.gz`, beside a git bundle of every branch of main as `main/<date>.bundle`, with the blob store's endpoint and key. It then removes backups older than `--keep-days` (30), and refuses an empty dump. Run it daily on the server, for example from a systemd timer, through the coordinator's own image and settings:

```sh
#!/usr/bin/env bash
set -euo pipefail
cd <deployment directory>
dump=$(mktemp)
trap 'rm -f "$dump"' EXIT
docker compose exec -T postgres pg_dump -U openware openware | gzip > "$dump"
docker compose run --rm -T --no-deps coordinator openware-coordinator backup < "$dump"
```

To restore, create the database again from the dump, and the repository from the bundle:

```sh
gunzip -c <date>.sql.gz | docker compose exec -T postgres psql -U openware openware
git clone --bare <date>.bundle <data directory>/main.git
```

## When the server restarts

Nothing has to be done. Docker starts every service again, in any order, and each waits for what it needs. Work a restart cut short is taken up: a round that was being evaluated, a direct merge that was being made and a release that was being built. The coordinator removes the lock files that a push it was making left in the repository, and a validator or the releaser makes its copy of the repository again when it was not whole. Docker itself has to start with the server (`systemctl is-enabled docker`), as does the tunnel in front of the coordinator, if there is one.

## Day to day

- **Spec.** Edit `product/spec/<project>.yaml` and merge it to main. Features and bugs are tasks; each bug names its feature and severity. Write one validation test for each criterion and each bug with it, titled with the id ([validation.md](../validation.md#writing-validation-tests)): the tests are how validators decide that a task is done, so a task without a test can never be met. Changes apply from the next round.
- **Owner merges.** To put your own change for a project on main without a round, for example the foundation of a tool you have just added, work in a clone of the public repository and run `uv run miner merge --project <project> --reason "<why>"` from `subnet/`. It reads `OPENWARE_COORDINATOR_URL` and `OPENWARE_ADMIN_TOKEN` from `subnet/.env.local`, so nothing is typed into a console. The coordinator checks only that the change keeps to the project's tool directory, applies on main and builds, then merges it: no validator scores it, no winner check runs, and it earns nothing. The ledger records it, the spec lists the criteria and bugs main meets after it, and the owner page lists it with its outcome ([subnet.md](../subnet.md#owner-merges)). The project and its spec must be on main first; they are owner files, which you push to `main.git` as before.
- **Your own agent miner.** To let the agent miner work on the subnet's main with [direct merges](devsim-miner.md#direct-merges), run a gateway on your own machine. It shows the miner the subnet's main as a sim's `staging`, and sends each push to the coordinator as an owner merge. The gateway holds the admin token and the miner does not, because its agent can run any command. From `subnet/`:

  ```sh
  uv run openware-devsim --data <folder> testnet-gateway --host <address> --port <port> --public-url http://<address>:<port> --coordinator <coordinator URL> --admin-token-file <file> --main <git URL of main.git>
  uv run openware-devsim --data <folder> miner add <name> --direct
  ```

  Set the miner up as in [devsim-miner.md](devsim-miner.md) with the gateway's address and the token the second command prints. Listen only on an address the miner alone can reach, because the gateway has no HTTPS. A push waits while the coordinator is away, and is never merged twice.
- **Limits.** The coordinator's container may use 12 GB of memory; `OPENWARE_COORDINATOR_MEMORY` in the server's `.env` sets another limit, such as `8g`. The API ends first when it is reached, and starts again. Each service keeps at most 250 MB of logs.
- **Winner check.** A round's record lists each submission the merge queue passed over, with the reason. One that failed the winner check has the severity of its worst issue and the penalty. A check that could not run merges nothing for that project in that round and penalises nobody; the coordinator's log says why.
- **Security reviews.** The AI model reviews each round winner in its winner check and each changed tool before production ([subnet.md](../subnet.md#security-reviews)). A high or critical finding stops that merge or holds that tool at production's build; the owner page lists every winner's review under Security review and each held tool under Releases. Medium and low findings block nothing: list a bug in the spec, revert the merge or turn off the tool if one needs it.
- **Emergency controls.** Revert a merge, pause a project or ban a coldkey from the owner page. Each action is published to the ledger with its reason.

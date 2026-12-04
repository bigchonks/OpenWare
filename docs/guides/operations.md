# Operations guide

How the owner runs the subnet in public: the coordinator and indexer, signed images for validators, the release service and the subnet site. [docs/architecture.md](../architecture.md) shows who runs what.

## What the owner runs

| Part | Where | From |
|---|---|---|
| Coordinator, indexer, Postgres | One server with Docker | [`subnet/deploy/owner`](../../subnet/deploy/owner) |
| Submission blobs | An S3-compatible bucket, such as Cloudflare R2 | |
| Images | A public container registry | [`subnet/Dockerfile`](../../subnet/Dockerfile) |
| Releaser | The same server, with the `releases` profile | [`subnet/deploy/owner`](../../subnet/deploy/owner) |
| Release service | A Cloudflare Worker with the releases R2 bucket | [`services/releases`](../../services/releases) |
| Subnet site | Any static host | [`apps/subnet-site`](../../apps/subnet-site) |

The coordinator needs Docker access: its screener and merge queue run the harness. The merge queue also runs the winner check, which serves a round's winner in the sandbox and uses its interface in Chromium, Firefox and WebKit before it merges ([validation.md](../validation.md#the-winner-check)). Give the server the validator hardware in [validator.md](validator.md#requirements).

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

Create a bucket for submission blobs, and an access key that can read and write it. For Cloudflare R2, create the bucket in the Cloudflare dashboard, then an R2 API token with Object Read and Write on that bucket. The endpoint is `<account id>.r2.cloudflarestorage.com` and the region is `auto`.

## 3. Image

From the repository root, build the image, push it, and read its digest. `<registry>` is the registry and the account the image goes to, such as `ghcr.io/owner`, and `<version>` is a tag for this build:

<!-- test: owner-image -->
```sh
docker build --tag <registry>/openware-subnet:<version> subnet
docker push <registry>/openware-subnet:<version>
docker inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' <registry>/openware-subnet:<version> | grep "^<registry>/openware-subnet@" > image.txt
```

`image.txt` now holds the image pinned by digest, such as `ghcr.io/owner/openware-subnet@sha256:...`. Everything runs that exact image.

## 4. Coordinator and indexer

On the server, copy `subnet/deploy/owner` to a directory, copy `.env.example` to `.env` there, and fill in every value. Docker Compose reads that file, so nothing has to be set in the console. The `OPENWARE_MODEL_*` values are for the post-merge security audit only. No evaluation, screening or merge check uses a model, and validators and miners need none. Set `OPENWARE_IMAGE` to the digest in `image.txt`. Then create the repository the coordinator merges into, and start the services. In the commands, `<deployment directory>` is the directory you copied to, `<data directory>` is the path you gave `OPENWARE_DATA_DIR`, and `<repository URL>` is the repository whose main the subnet starts from:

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

`main.git` is the only place main changes: the coordinator merges and reverts there, and the owner pushes spec changes there, for example `git push <server>:<OPENWARE_DATA_DIR>/main.git main`. With `OPENWARE_PUBLIC_REMOTE` set to the public repository's git URL, including credentials that may push, the coordinator pushes main there within seconds of each change. It only fast-forwards, so a public main that moved on its own is logged, never overwritten. Validators and miners read the public repository.

Postgres keeps its data in the `postgres` Docker volume. Back it up with `docker compose exec postgres pg_dump -U openware openware`.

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

The release service is the only writer of the releases bucket. The platform's Workers only read it.

```sh
cd services/releases
npx wrangler r2 bucket create openware-releases
npx wrangler secret put ADMIN_TOKEN
npx wrangler deploy --var ALLOWED_ORIGINS:'["https://subnet.example"]'
```

Set `OPENWARE_RELEASE_API` to the service's URL and `OPENWARE_RELEASE_TOKEN` to its `ADMIN_TOKEN` in the server's `.env`, then start the releaser:

```sh
docker compose --profile releases up --detach
```

The Openware app, the desktop program that installs every desktop app, is packaged and published by hand after a change to it ([platform.md](../platform.md#the-openware-app)):

```sh
scripts/openware-package.sh --environments <environments.json> --key <update-key.pem>
pnpm --filter @openware/releases publish:local --only openware --api <release service URL> --token <ADMIN_TOKEN>
```

Sign it with the key the desktop tools are signed with. It reaches production with the next promotion.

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

The site's public pages read the coordinator's public API. The owner page asks for the admin and release tokens and keeps them only in the browser tab.

## Day to day

- **Spec.** Edit `product/spec/<project>.yaml` and merge it to main. Features and bugs are tasks; each bug names its feature and severity. Write one validation test for each criterion and each bug with it, titled with the id ([validation.md](../validation.md#writing-validation-tests)): the tests are how validators decide that a task is done, so a task without a test can never be met. Changes apply from the next round.
- **Owner merges.** To put your own change for a project on main without a round, for example the foundation of a tool you have just added, work in a clone of the public repository and run `uv run miner merge --project <project> --reason "<why>"` from `subnet/`. It reads `OPENWARE_COORDINATOR_URL` and `OPENWARE_ADMIN_TOKEN` from `subnet/.env.local`, so nothing is typed into a console. The coordinator checks only that the change keeps to the project's tool directory, applies on main and builds, then merges it: no validator scores it, no winner check runs, and it earns nothing. The ledger records it, the spec lists the criteria and bugs main meets after it, and the owner page lists it with its outcome ([subnet.md](../subnet.md#owner-merges)). The project and its spec must be on main first; they are owner files, which you push to `main.git` as before.
- **Winner check.** A round's record lists each submission the merge queue passed over, with the reason. One that failed the winner check has the severity of its worst issue and the penalty. A check that could not run merges nothing for that project in that round and penalises nobody; the coordinator's log says why.
- **Audit findings.** The owner page lists the post-merge security audit's findings, most severe first. They never block a merge or become tasks; list a bug in the spec, revert the merge or turn off the tool.
- **Emergency controls.** Revert a merge, pause a project or ban a coldkey from the owner page. Each action is published to the ledger with its reason.

# Validator guide

Validators check every revealed submission with the harness, post signed score reports to the coordinator, verify the coordinator's ledger, and set weights on the chain. Every validator runs the same code on the same inputs, so their scores agree.

## Requirements

- A server with 16 vCPU, 64 GB RAM and 1 TB NVMe, running Linux with Docker. No GPU.
- A Bittensor wallet whose hotkey is registered on the subnet with a validator permit.

No model and no API key are needed. A validator decides every submission with code: the gates, the owner's validation tests and the benchmarks ([harness.md](../harness.md)).

## What runs

Two containers, from [`subnet/deploy/validator`](../../subnet/deploy/validator):

| Container | Does |
|---|---|
| `validator` | Fetches each round's tasks, checks them against the chain's reveal, runs the harness in sandbox containers, posts signed reports, verifies the ledger and sets weights |
| `updater` | Keeps `validator` on the image the subnet owner signed (see [Updates](#updates)) |

Both drive the host's Docker daemon through its socket: the harness starts a fresh sandbox container for every stage, with no network. Submitted code only ever runs in those sandboxes.

## Set up

Choose a directory for the deployment files, such as `/srv/openware-validator`, and one for data, such as `/srv/openware-validator-data`. The commands below name them `<deployment directory>` and `<data directory>`, and `<repository URL>` is the public repository, which the owner publishes.

Copy the deployment files from the repository:

<!-- test: validator-install -->
```sh
git clone --depth 1 <repository URL> openware-repository
mkdir -p <deployment directory> <data directory>
cp openware-repository/subnet/deploy/validator/docker-compose.yml <deployment directory>/
cp openware-repository/subnet/deploy/validator/.env.example <deployment directory>/.env
```

Edit `.env` in the deployment directory and set every value. Docker Compose reads that file, so nothing has to be set in the console:

| Variable | Holds |
|---|---|
| `OPENWARE_IMAGE` | The image to start with, pinned by digest: the newest release at `<coordinator>/v1/image` |
| `OPENWARE_DEPLOY_DIR`, `OPENWARE_DATA_DIR` | The two directories above, as absolute paths |
| `OPENWARE_CHAIN_URL`, `OPENWARE_NETUID` | A chain endpoint and the subnet's netuid |
| `OPENWARE_COORDINATOR_URL` | The coordinator API |
| `OPENWARE_REPO_URL` | The public repository, which the validator mirrors |
| `OPENWARE_WALLET_DIR` | The directory holding your wallets, usually `~/.bittensor/wallets` |
| `OPENWARE_VALIDATOR_WALLET_NAME`, `OPENWARE_VALIDATOR_WALLET_HOTKEY` | Your wallet and hotkey names |

The validator signs with its hotkey only. Of your wallet, the server needs the hotkey file and `coldkeypub.txt`; the coldkey itself is never read, so keep it on another machine.

On a local development chain, set `OPENWARE_VALIDATOR_DEV_URI`, such as `//Alice`, in place of the wallet.

Start both containers:

<!-- test: validator-start -->
```sh
cd <deployment directory>
docker compose up --detach
```

## Check it works

In the deployment directory:

```sh
docker compose logs --follow validator
```

Within a round you see the validator mirror the repository, evaluate tasks and post reports. The subnet site's round page lists each submission's consensus score, and `<coordinator>/v1/rounds/<n>/reports` lists every validator's signed report once the round is finalized.

The first evaluation builds the sandbox image and then main in it, which takes a while. Later rounds reuse both: the image until a lockfile changes, and main's build and its validation test outcomes per commit.

## Updates

The owner publishes each new image as a signed release: the image digest and the `weights_version` it needs, signed with the subnet owner hotkey recorded on the chain. The updater checks `<coordinator>/v1/image` every minute. When a newer release appears, it checks the signature against the owner hotkey it reads from the chain, pulls the image by its digest and recreates `validator` on it.

- An image that is not signed by the owner hotkey is refused. A compromised registry or coordinator cannot run code on your server.
- An older release than the one running is refused, so an old signature cannot roll you back.
- If `validator` runs anything other than the signed image, the updater restores it, also while the coordinator is unreachable or publishes a release the updater refuses.
- When scoring changes, the owner bumps `weights_version` on the chain. The chain refuses weights from older versions, so an outdated validator stops setting weights until it updates. The updater makes that automatic.

To see what runs, in the deployment directory:

```sh
docker compose ps --format '{{.Service}} {{.Image}}'
cat <data directory>/updater/applied.json
```

Put local changes, such as resource limits or an extra network, in `docker-compose.override.yml` next to `docker-compose.yml`. The updater keeps them when it recreates the container.

## Settings you can change

| Variable | Default | Does |
|---|---|---|
| `OPENWARE_UPDATER_INTERVAL` | `60` | Seconds between update checks |
| `OPENWARE_PARALLEL` | What the server has room for | How many submissions are evaluated at once. Each may use 4 cores and 6 GB of memory, so a server with 16 cores and 64 GB runs four ([Side by side](../subnet.md#side-by-side)) |
| `OPENWARE_BENCHMARKS` | `true` | `false` turns benchmarks off. Leave it on: a validator that measures no benchmark reports other values than the rest |

Scoring is the same for everyone and is not configurable. See [docs/harness.md](../harness.md) for every harness setting.

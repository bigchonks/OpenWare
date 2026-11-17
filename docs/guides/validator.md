# Validator guide

Validators check every revealed submission with the harness, post signed score reports to the coordinator, verify the coordinator's ledger, and set weights on the chain. Every validator runs the same code on the same inputs, so their scores agree.

## Requirements

- A server with 16 vCPU, 64 GB RAM and 1 TB NVMe, running Linux with Docker. No GPU.
- A Bittensor wallet whose hotkey is registered on the subnet with a validator permit.
- An API key for the pinned model the owner announces. The browser agent and the quality review call it, through a proxy with a per-round budget.

## What runs

Two containers, from [`subnet/deploy/validator`](../../subnet/deploy/validator):

| Container | Does |
|---|---|
| `validator` | Fetches each round's tasks, checks them against the chain's reveal, runs the harness in sandbox containers, posts signed reports, verifies the ledger and sets weights |
| `updater` | Keeps `validator` on the image the subnet owner signed (see [Updates](#updates)) |

Both drive the host's Docker daemon through its socket: the harness starts a fresh sandbox container for every stage, with no network. Submitted code only ever runs in those sandboxes.

## Set up

Choose a directory for the deployment files, such as `/srv/suite-validator`, and one for data, such as `/srv/suite-validator-data`. The commands below name them `<deployment directory>` and `<data directory>`, and `<repository URL>` is the public repository, which the owner publishes.

Copy the deployment files from the repository:

<!-- test: validator-install -->
```sh
git clone --depth 1 <repository URL> suite-repository
mkdir -p <deployment directory> <data directory>
cp suite-repository/subnet/deploy/validator/docker-compose.yml <deployment directory>/
cp suite-repository/subnet/deploy/validator/.env.example <deployment directory>/.env
```

Edit `.env` in the deployment directory and set every value. Docker Compose reads that file, so nothing has to be set in the console:

| Variable | Holds |
|---|---|
| `SUITE_IMAGE` | The image to start with, pinned by digest: the newest release at `<coordinator>/v1/image` |
| `SUITE_DEPLOY_DIR`, `SUITE_DATA_DIR` | The two directories above, as absolute paths |
| `SUITE_CHAIN_URL`, `SUITE_NETUID` | A chain endpoint and the subnet's netuid |
| `SUITE_COORDINATOR_URL` | The coordinator API |
| `SUITE_REPO_URL` | The public repository, which the validator mirrors |
| `SUITE_WALLET_DIR` | The directory holding your wallets, usually `~/.bittensor/wallets` |
| `SUITE_VALIDATOR_WALLET_NAME`, `SUITE_VALIDATOR_WALLET_HOTKEY` | Your wallet and hotkey names |
| `SUITE_MODEL_URL`, `SUITE_MODEL`, `SUITE_MODEL_API_KEY` | The pinned model's endpoint and name, and your API key |

The validator signs with its hotkey only. Of your wallet, the server needs the hotkey file and `coldkeypub.txt`; the coldkey itself is never read, so keep it on another machine.

On a local development chain, set `SUITE_VALIDATOR_DEV_URI`, such as `//Alice`, in place of the wallet.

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

The first evaluation builds main in the sandbox image, which takes several minutes. Later rounds reuse the build.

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
| `SUITE_UPDATER_INTERVAL` | `60` | Seconds between update checks |
| `SUITE_MODEL_SETTINGS` | None | Request settings for the model as JSON, as the owner announces them |
| `SUITE_MODEL_NETWORK` | `bridge` | A Docker network the sandbox's model proxy joins, if the model is only reachable there |

Scoring is the same for everyone and is not configurable. See [docs/harness.md](../harness.md) for every harness setting.

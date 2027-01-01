# Validator guide

This guide sets up a validator from nothing. It uses the values of the testnet, the only network that runs today ([networks](../../README.md#networks)).

## What a validator does

Miners submit changes to Openware's apps. Every hour, when a round closes, your validator:

1. Fetches the round's submissions and checks them against what the miners recorded on the chain.
2. Tests each one in a sealed container on your server, with the tests the owner wrote for each app.
3. Sends its signed results to the coordinator, which combines those of all validators by stake.
4. Checks the public ledger the coordinator writes, against the chain and the other validators' signed results.
5. Sets the miners' weights on the chain, which decide their pay.

It needs no daily work: it runs by itself and updates itself. Every validator runs the same code on the same submissions, so their scores agree. Only code decides, so you need no AI and no API key. [Rewards](rewards.md) explains how a submission is scored, and [harness.md](../harness.md) every check.

## Requirements

| | Minimum | Recommended |
|---|---|---|
| Processor | 4 cores | 8 cores |
| Memory | 16 GB | 24 GB |
| Free disk | 100 GB | 200 GB |
| Graphics card | None | None |
| System | 64-bit Linux with Docker | A server used for nothing else |
| Network | Outgoing connections only. No open port is needed | |

More cores and memory mean more submissions tested at the same time. Each one gets 4 cores and up to 6 GB of memory:

| Server | At the same time | In an hour, for the largest apps |
|---|---|---|
| 4 cores, 8 GB | 1 | About 9 |
| 8 cores, 16 GB | 2 | About 18 |
| 8 cores, 24 GB, with `OPENWARE_PARALLEL=4` | 4 | About 18 |
| 12 cores, 48 GB, with `OPENWARE_PARALLEL=6` | 6 | About 27 |

The last row was measured with 16 submissions to 12 apps, which took 36 minutes and at most 17 GB of memory. The others follow from it by their cores, which were the limit: more submissions at once on the same cores make each one slower. A round needs at least one check for each app, and one more for each claim that turns out to be too high ([scoring.md](../scoring.md#claims)). The first check of each new version of an app takes about 3 minutes longer, because your server also tests that version. A round waits for your server as long as results keep coming, so a small server makes the next round open later. Once an hour passes without one, what it has not finished counts from the other validators only.

The disk holds the test environment (9 GB, and up to three versions of it), the last ten versions of the apps (1 to 5 GB each) and Docker's own build files.

You also need **a hotkey with a validator permit**:

- **Register** the hotkey on the subnet, as [a miner does](miner.md#3-register).
- **Stake.** The chain gives permits to the 64 hotkeys with the most stake on the subnet and works them out again every 72 minutes or so. The coordinator counts a validator's results from a stake of 1,000. The chain itself may ask for more before it accepts weights; [Bittensor's validator guide](https://www.bittensor.com/docs/guides/validating) explains stake and permits.

`uv run btcli subnets metagraph 627 --network test`, from `subnet/`, shows every hotkey's stake and whether it has a permit.

## What runs

Two containers, from [`subnet/deploy/validator`](../../subnet/deploy/validator):

| Container | Does |
|---|---|
| `validator` | Fetches each round's tasks, checks them against the chain's reveal, runs the harness in sandbox containers, posts signed reports, verifies the ledger and sets weights |
| `updater` | Keeps `validator` on the image the subnet owner signed (see [Updates](#updates)) |

Both drive the host's Docker daemon through its socket: the harness starts a fresh sandbox container for every stage, with no network. Submitted code only ever runs in those sandboxes. Access to that socket is as good as full control of the server, so keep nothing else of value on it.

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
| `OPENWARE_IMAGE` | The image to start with, pinned by digest: the value of `image` at `<coordinator>/v1/image`, such as https://testnet-coordinator.openware.app/v1/image |
| `OPENWARE_DEPLOY_DIR`, `OPENWARE_DATA_DIR` | The two directories above, as absolute paths |
| `OPENWARE_CHAIN_URL`, `OPENWARE_NETUID` | A chain endpoint and the subnet's number. For the testnet, `wss://test.finney.opentensor.ai:443` and `627` |
| `OPENWARE_COORDINATOR_URL` | The coordinator: `https://testnet-coordinator.openware.app` |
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

The owner publishes each new image as a signed release: the image digest and the `weights_version` it needs, signed with the subnet owner hotkey recorded on the chain. The updater checks `<coordinator>/v1/image` every minute. When a newer release appears, it checks the signature against the owner hotkey it reads from the chain, pulls the image by its digest, recreates `validator` on it and removes the older images.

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
| `OPENWARE_PARALLEL` | What the server has room for | How many submissions are evaluated at once. Each may use 4 cores and 6 GB of memory, so a server with 16 cores and 32 GB runs four ([Side by side](../subnet.md#side-by-side)) |
| `OPENWARE_BENCHMARKS` | `true` | `false` turns benchmarks off. Leave it on: a validator that measures no benchmark reports other values than the rest |

Scoring is the same for everyone and is not configurable. See [docs/harness.md](../harness.md) for every harness setting.

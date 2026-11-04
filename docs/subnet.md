# Subnet services

The round loop runs as four programs, all in [`subnet/`](../subnet):

| Program | Run by | Does |
|---|---|---|
| `suite-coordinator` | Owner | Round clock, signed uploads, blob store, screener, spec state, ledger, merge queues, emergency controls, HTTP API |
| `suite-indexer` | Owner | Records commitments, reveals, registrations and `AlphaBurned` events from finalized blocks into the coordinator database |
| `suite-validator` | Each validator | Checks each revealed submission against the chain, runs the harness, posts signed score reports, verifies the ledger, sets weights |
| `miner` | Each miner | `check`, `spec`, `submit`, `status` |

How submissions are sealed is in [formats.md](formats.md). How they are scored is in [scoring.md](scoring.md), and how scores become weights is in [incentives.md](incentives.md).

## A round, step by step

1. The coordinator opens round N. It closes at the first drand round after `R` seconds.
2. A miner burns alpha for upload credit, uploads one sealed blob per project with a signed request, then commits one timelocked commitment holding every project's keys.
3. At the close, the chain decrypts each commitment. The indexer records the reveal.
4. Once every commitment has revealed, or after `reveal_grace_seconds`, the coordinator checks every seal ([formats.md](formats.md#checks-after-reveal)). Valid submissions and still-eligible carry-overs go through the screener.
5. The coordinator fixes main for the round and publishes the evaluation tasks. Each validator checks every task against the chain's reveal, evaluates it with the harness, and posts a signed report.
6. Once every validator that reported in one of the last 10 rounds has reported, or after `report_seconds`, the coordinator writes the stake-weighted consensus to the ledger. Each project's merge queue merges the best submission that still passes on current main.
7. The coordinator writes the round record. Validators verify the new records, recompute each miner's score and set weights.

Round N+1 collects submissions while round N is evaluated. A round is evaluated only after every earlier round is finalized, so each round's main includes every earlier merge.

## Coordinator

```sh
cd subnet
uv run suite-coordinator serve     # migrates the database, then runs the round loop and the API on port 8000
uv run suite-coordinator migrate   # migrations only
```

| Variable | Holds |
|---|---|
| `SUITE_DATABASE_URL` | Postgres, for example `postgresql+psycopg://user:pass@host/db`. SQLite works for development. |
| `SUITE_CHAIN_URL`, `SUITE_NETUID` | Chain endpoint and subnet |
| `SUITE_REPO` | Bare git repository holding `main`. Merges and reverts are pushed here. |
| `SUITE_COORDINATOR_DEV_URI` or `SUITE_COORDINATOR_WALLET_NAME`, `_WALLET_HOTKEY`, `_WALLET_PATH` | The hotkey that signs the ledger and receives signed requests |
| `SUITE_S3_ENDPOINT`, `SUITE_S3_BUCKET`, `SUITE_S3_ACCESS_KEY`, `SUITE_S3_SECRET_KEY`, `SUITE_S3_SECURE` | S3-compatible blob store, such as Cloudflare R2 |
| `SUITE_BLOB_DIR` | A directory for blobs instead of S3, for development |
| `SUITE_ADMIN_TOKEN` | Bearer token for the dashboard and emergency controls |
| `SUITE_MIN_VALIDATOR_STAKE` | Stake a permit holder needs to be expected to report. Default 1000. |
| `SUITE_ROUNDS` | Round settings to use instead of main's `product/rounds.yaml` |
| `SUITE_HARNESS_CACHE`, `SUITE_COORDINATOR_WORK` | Harness cache and scratch space |
| `SUITE_EVIDENCE_SCRIPT` | Scripted evidence for loop tests ([harness.md](harness.md#modes)). Never set in production. |

### API

Reads are public. Uploads and reports are signed with the sender's hotkey (btauth/1) and addressed to the coordinator's hotkey. Admin calls need `Authorization: Bearer <SUITE_ADMIN_TOKEN>`.

| Method and path | Returns or does |
|---|---|
| `GET /v1/info` | Version, netuid, coordinator hotkey, main commit |
| `GET /v1/rounds/current` | The open round, its closing drand round and the upload price |
| `GET /v1/rounds`, `GET /v1/rounds/{n}` | Round summaries; one round with its evaluations and ledger records |
| `GET /v1/rounds/{n}/evaluations` | What validators evaluate: keys, digests and evaluation context per submission |
| `GET /v1/rounds/{n}/reports` | Every signed score report, once the round is finalized |
| `POST /v1/reports` | A validator's signed report (signed request) |
| `POST /v1/uploads?project=&bundle_sha256=&round=` | A sealed blob (signed request) |
| `GET /v1/credit/{coldkey}` | Burned credit left and the upload price |
| `GET /v1/blobs/{sha256}` | A stored blob |
| `GET /v1/spec` | Every project's features and which criteria are met |
| `GET /v1/ledger?after=&limit=` | Ledger records in order |
| `GET /v1/submissions?hotkey=&round=` | Submissions and their status |
| `GET /v1/scores` | Miner scores and weights replayed from the ledger |
| `GET /v1/controls` | Paused projects, disabled tools, banned coldkeys |
| `GET /v1/dashboard` | Admin: merges ranked by risk and impact, round results, rollout health |
| `POST /v1/admin/revert` | Admin: revert a merged submission and reopen what it closed |
| `POST /v1/admin/controls/{pause,disable_tool,ban}` | Admin: `{target, on, reason}` |
| `POST /v1/admin/issues` | Admin: add a triaged bug that fixes can claim |

The owner dashboard in [`apps/dashboard`](../apps/dashboard) uses these endpoints.

## Indexer

```sh
uv run suite-indexer   # reads SUITE_DATABASE_URL, SUITE_CHAIN_URL, SUITE_NETUID, SUITE_INDEXER_START_BLOCK
```

It follows finalized blocks and needs the state of each block it reads, so it must run close to the head. A node prunes old state, so after downtime longer than the node's pruning window, point it at an archive node.

## Validator

```sh
uv run suite-validator   # SUITE_COORDINATOR_URL, SUITE_CHAIN_URL, SUITE_NETUID, SUITE_REPO_URL,
                         # SUITE_VALIDATOR_DEV_URI or SUITE_VALIDATOR_WALLET_*, SUITE_VALIDATOR_STATE
```

The validator keeps a mirror of the repository, its verified copy of the ledger, and the submissions it has reported, in `SUITE_VALIDATOR_STATE`. It refuses to evaluate any task whose keys or digests differ from the chain's reveal. The harness needs Docker and the model settings described in [harness.md](harness.md).

## Miner

```sh
uv run miner spec                                      # open criteria and the current round
uv run miner check --manifest manifest.yaml            # the whole harness on your working tree
uv run miner submit --manifest pdf.yaml --manifest example.yaml
uv run miner status
```

`submit` builds one patch per manifest from the project's tool directory, seals it, burns alpha if the coldkey's credit is short, uploads every blob, and makes one commitment. A second `submit` in the same round replaces the first commitment, so it needs `--replace` and every project again. Network options: `--coordinator`, `--chain`, `--netuid`, and either `--wallet-name` with `--wallet-hotkey`, or `--dev-uri` on a local chain.

## Local chain and end-to-end test

`suite_chain.localnet.bootstrap` creates a subnet on a local development chain with fast settings: weights in plain text, no weight rate limit, tempo 20. It then funds, registers and stakes the given validator and miner keys.

```sh
cd subnet
uv run pytest -m e2e e2e
```

The test starts [`e2e/docker-compose.yml`](../subnet/e2e/docker-compose.yml): the local chain (pinned by digest), Postgres, the coordinator, the indexer and two validators, built from [`subnet/Dockerfile`](../subnet/Dockerfile). Three scripted miners run 20 consecutive rounds on the PDF toolkit and the example tool, with parallel merges, carry-over, a resubmission and a conflict. The test checks the ledger and that both validators set matching weights. The harness runs with scripted evidence, so no builds or browsers run and no model is needed. Blobs are kept in a shared directory. Set `SUITE_E2E_KEEP=1` to leave the stack running.

The chain fetches drand pulses from public drand endpoints, so the chain container needs outbound internet access.

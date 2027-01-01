# Subnet services

The subnet runs as these programs, all in [`subnet/`](../subnet). The guides for running them in public are in [docs/guides](guides): [miners](guides/miner.md), [the default miner](guides/default-miner.md), [validators](guides/validator.md) and [operations](guides/operations.md).

| Program | Run by | Does |
|---|---|---|
| `openware-coordinator` | Owner | Round clock, signed uploads, blob store, screener, spec state, ledger, merge queues with the winner check, [owner merges](#owner-merges), the [security reviews](#security-reviews), mirroring main to the public repository, signed image releases, emergency controls, HTTP API |
| `openware-indexer` | Owner | Records commitments, reveals and registrations from finalized blocks into the coordinator database |
| `openware-validator` | Each validator | Checks each revealed submission against the chain, runs the harness, posts signed score reports, verifies the ledger, sets weights |
| `openware-releaser` | Owner | Builds every new commit on main in the sandbox image and publishes changed tools to staging ([platform.md](platform.md)) |
| `openware-updater` | Each validator; the owner signs | `run` keeps a validator on the newest image the subnet owner signed; `sign` and `publish` make and publish a signed release |
| `openware-subnet` | Owner | `setup` registers and activates the subnet and applies `product/chain.yaml`; `status` shows the balance, the registration price and any setting that differs ([operations guide](guides/operations.md#1-subnet)) |
| `miner` | Each miner; the owner for `merge` | `check`, `spec`, `submit`, `status`, and the owner's `merge` |

How submissions are sealed is in [formats.md](formats.md). How they are scored is in [scoring.md](scoring.md), and how scores become weights is in [incentives.md](incentives.md).

## A round, step by step

1. The coordinator opens round N. It closes at the first drand round after `R` seconds.
2. A miner uploads one sealed blob per project with a signed request, then commits one timelocked commitment holding every project's keys. `uploads` in [`product/rounds.yaml`](../product/rounds.yaml) limits the projects a miner submits to and the miners a project takes in a round.
3. At the close, the chain decrypts each commitment. The indexer records the reveal.
4. The coordinator waits until the indexer has recorded the chain up to the round's close. Then, once every commitment has revealed, or once the indexer has recorded `reveal_grace_seconds` of blocks after the close, it fixes main for the round and checks every seal ([formats.md](formats.md#checks-after-reveal)). Both waits are measured at the indexer's last block, so an indexer that is behind makes a round late and never costs a miner a submission. It then looks whether each new submission and carry-over applies on main and stays in its project, which takes seconds.
5. The coordinator publishes the evaluation tasks. Each validator checks every task against the chain's reveal and reads the score its manifest claims. In each project it tests the submission with the highest claim, posts a signed report, and goes on to the next only while a claim is higher than the best score found ([scoring.md](scoring.md#claims)). It reports the rest as untested. The projects are tested side by side.
6. Once every validator that reported in one of the last 10 rounds has reported, or once none has sent a report for `report_seconds`, the coordinator writes the stake-weighted consensus to the ledger. Each project's merge queue runs the merge check on its best submission rebased onto current main: every gate, the validation tests, every benchmark and the winner check, which runs the interface check and the accessibility spec in three browsers in the sandbox ([harness.md](harness.md#modes)). The first submission that passes merges; one that fails passes the turn to the next. One that fails the winner check also loses a penalty, which the round record states ([scoring.md](scoring.md#winners-and-merging)). A check that cannot run (a `VALIDATOR_*` error) runs once more, and if it cannot run then either, that project merges nothing this round and the submission stays in carry-over. A project that has merged for `merge_seconds` ([`product/rounds.yaml`](../product/rounds.yaml)) starts no further check: the submissions it has not reached keep their place. A queue that breaks merges nothing and holds up no other project.
7. The coordinator writes the round record. Validators verify the new records, recompute each miner's score and set weights.

One submission cannot stop a round. What a bundle holds is checked at intake, text from miners is made storable before it is recorded, and a submission whose first look keeps failing on the coordinator's side for 10 minutes, as in an outage of the blob store, goes on to the validators. A ban or a pause also takes a submission out of a round that is still being screened.

Round N+1 collects submissions while round N is evaluated. A round is evaluated only after every earlier round is finalized, so each round's main includes every earlier merge.

Each of these steps can stop anywhere, for example when the coordinator restarts, and run again. Intake fixes the round's main and records its submissions and rejections in one transaction, and a second run screens what that intake left pending. The consensus is written once. A merge that reached main before the database recorded it is found by the `Submission:` line that ends its commit message, so a project that already merged does not run its queue again; the others run theirs. The queue notes each refusal in the coordinator's work directory as it goes, so a second run still records the penalties of the first.

## Coordinator

```sh
cd subnet
uv run openware-coordinator serve     # migrates the database, then runs the round loop and the API on port 8000
uv run openware-coordinator migrate   # migrations only
uv run openware-coordinator api       # the API alone, as serve runs it
```

`serve` runs the API in a process of its own and starts it again whenever it ends. Whatever is done to the public API, the round clock, merges and the ledger go on.

`serve` takes `--host` and `--port`. The default host is `0.0.0.0`, every interface, which the container image relies on. Run by hand, outside a container, pass `--host 127.0.0.1` unless other machines should reach the API. The owner's Compose file publishes the port on 127.0.0.1 only; `OPENWARE_COORDINATOR_PORT` in its `.env` changes that host port from 8000.

| Variable | Holds |
|---|---|
| `OPENWARE_DATABASE_URL` | Postgres, for example `postgresql+psycopg://user:pass@host/db`. SQLite works for development. |
| `OPENWARE_CHAIN_URL`, `OPENWARE_NETUID` | Chain endpoint and subnet |
| `OPENWARE_REPO` | Bare git repository holding `main`. Merges and reverts are pushed here. |
| `OPENWARE_COORDINATOR_DEV_URI` or `OPENWARE_COORDINATOR_WALLET_NAME`, `_WALLET_HOTKEY`, `_WALLET_PATH` | The hotkey that signs the ledger and receives signed requests |
| `OPENWARE_S3_ENDPOINT`, `OPENWARE_S3_BUCKET`, `OPENWARE_S3_ACCESS_KEY`, `OPENWARE_S3_SECRET_KEY`, `OPENWARE_S3_SECURE`, `OPENWARE_S3_REGION` | S3-compatible blob store, such as Cloudflare R2 (region `auto`) |
| `OPENWARE_PUBLIC_REMOTE` | Git URL of the public repository; main is pushed there after each change, fast-forward only. A failed push is logged without the URL's user and password. |
| `OPENWARE_BLOB_DIR` | A directory for blobs instead of S3, for development |
| `OPENWARE_ADMIN_TOKEN` | Bearer token for the subnet site's owner page and emergency controls |
| `OPENWARE_MIN_VALIDATOR_STAKE` | Stake a permit holder needs to be expected to report. Default 1000. |
| `OPENWARE_ROUNDS` | Round settings to use instead of main's `product/rounds.yaml` |
| `OPENWARE_HARNESS_CACHE`, `OPENWARE_COORDINATOR_WORK` | Harness cache and scratch space |
| `OPENWARE_PARALLEL` | How many projects merge at once ([Side by side](#side-by-side)) |
| `OPENWARE_BENCHMARKS`, `OPENWARE_BENCH_INPUTS` | `false` turns benchmarks off; a directory of hidden benchmark inputs ([harness.md](harness.md#commands)) |
| `OPENWARE_EVIDENCE_SCRIPT` | Switches the harness to scripted evidence, for loop tests: validation outcomes come from markers in the trees and no sandbox stage runs ([harness.md](harness.md#scripted-evidence)). Never set in production. |
| `OPENWARE_MODEL_FAKE` | A file with a scripted reply used in place of the [AI model](#the-ai-model), for tests. Never set in production: every security review would come from the script. |
| `OPENWARE_RELEASE_API`, `OPENWARE_RELEASE_TOKEN` | The release service and its admin token, for the [staging review](#the-staging-review). Without them, no staging build gets a review, so a scheduled promotion takes no tool's new build. |

The coordinator signs with its hotkey only. Its wallet folder needs the hotkey file and `coldkeypub.txt`; the coldkey is never read, so it does not have to be on the server.

### API

Reads are public. Uploads and reports are signed with the sender's hotkey (btauth/1) and addressed to the coordinator's hotkey. Admin calls need `Authorization: Bearer <OPENWARE_ADMIN_TOKEN>`.

What a stranger may ask of it is limited ([`limits.py`](../subnet/coordinator/src/openware_coordinator/limits.py)):

- **Requests.** One address may have 32 requests running and make 200 at once, then 20 a second. More are answered 429, which validators and miners take as a reason to try again. An IPv6 sender counts by its /64 network. The address is the one the proxy names in `CF-Connecting-IP`, or last in `X-Forwarded-For`; requests from the server itself and its own networks are not counted.
- **Bodies.** A body over its path's size is answered 413, and one that has not arrived whole in 60 seconds 408.
- **Reports.** A report is read only once its signature shows that one of the last 20 rounds' validators sent it.
- **Answers that never change.** Ledger records and a finalized round's reports are read from the database once and then sent from memory. Full ledger pages and reports carry a `Cache-Control` that lets a cache keep them for good.

| Method and path | Returns or does |
|---|---|
| `GET /v1/info` | Version, netuid, coordinator hotkey, main commit |
| `GET /v1/rounds/current` | The newest round: its `status`, and once it has closed about when the next opens (`next_opens_at`), its closing drand round, the limits on submissions (`projects_per_miner`, `miners_per_project`) and how many miners each project has so far (`miners`) |
| `GET /v1/rounds`, `GET /v1/rounds/{n}` | Round summaries, with how many submissions each holds per status; one round with when its evaluation started and when it was finalized, its evaluations and its ledger records |
| `GET /v1/rounds/{n}/evaluations` | What validators evaluate: keys, digests and evaluation context per submission |
| `GET /v1/rounds/{n}/reports` | Every signed score report, once the round is finalized |
| `POST /v1/reports` | A validator's signed report (signed request) |
| `POST /v1/uploads?project=&bundle_sha256=&round=` | A sealed blob (signed request) |
| `GET /v1/blobs/{sha256}` | A stored blob |
| `GET /v1/spec` | Every project's app name, description, features with their value, and bugs, and which criteria are met and bugs fixed |
| `GET /v1/spec/{project}` | One project's spec in full: its interface rules, and each feature's criteria, controls and commands. It changes only when main does |
| `GET /v1/ledger?after=&limit=` | Ledger records in order |
| `GET /v1/ledger/head` | The newest record's sequence number and hash |
| `GET /v1/submissions?hotkey=&round=` | Submissions and their status |
| `GET /v1/scores` | Miner scores and weights replayed from the ledger |
| `GET /v1/controls` | Paused projects and banned coldkeys |
| `GET /v1/image`, `GET /v1/images` | The newest owner-signed image release, which validators' updaters run; every release |
| `GET /v1/admin/session` | Admin: `release_token`, the release service's token the coordinator holds, or null. It signs the owner page in with the admin token alone, so the admin token also opens the release controls |
| `GET /v1/dashboard` | Admin: merges ranked by risk and impact, the security reviews of round winners, round results, the newest owner merges, and the [AI model](#the-ai-model) without its key |
| `POST /v1/admin/audit-model` | Admin: `{api, url, model, api_key, settings}` sets the [AI model](#the-ai-model) once it answers one short request. A model that does not answer is answered with 409, and nothing is saved |
| `POST /v1/admin/audit-model/remove` | Admin: removes the AI model; winners then merge without a security review, and no tool's new build is promoted on schedule |
| `POST /v1/admin/revert` | Admin: revert a merged submission and reopen the criteria and bugs it closed |
| `POST /v1/admin/controls/{pause,ban}` | Admin: `{target, on, reason}`. Pausing a name that is not a project on main is answered with 409 and not recorded; lifting takes any target |
| `POST /v1/admin/image` | Admin: publish a signed image release. Refused unless the subnet owner hotkey signed it and it is newer than the last one |
| `POST /v1/admin/merges` | Admin: `{project, base_commit, patch, reason}` queues an [owner merge](#owner-merges) and returns its `id`. A project that is not on main is answered with 409 |
| `GET /v1/admin/merges/{id}` | Admin: an owner merge's `status` (`queued`, `running`, `merged` or `refused`), its `reason`, `message` (why it was refused), `main_before`, `commit`, whether it is `recorded`, and the criteria and bugs it met or opened again |

A request body may be at most `uploads.max_blob_kb` KB of [`product/rounds.yaml`](../product/rounds.yaml) for an upload or an owner merge, 8 MiB for a report and 64 KiB for anything else. A larger one is answered with 413 before it is read or its signature is checked.

`POST /v1/reports` stores a report only while the round is evaluating and its consensus is not yet written; after that it answers 409, so the published reports are exactly the ones the ledger's result was combined from. Every report must hold only finite numbers. A report with a result (status `scored` or `failed`) must also follow [`score-report.schema.json`](../schemas/score-report.schema.json) at the round's main commit and name the submission and the main commit it is posted for, which the validator's signature covers. Otherwise the answer is 400 with the reasons. A report with status `error` is otherwise stored as sent, because consensus leaves it out. Validators apply the same rule to the published reports: one that was signed for another submission or another main commit is not counted, and one consensus cannot read is left out by the coordinator and every validator alike ([`consensus.py`](../subnet/shared/src/openware_shared/consensus.py)).

The [subnet site](../apps/subnet-site) uses these endpoints. Releases of the tools are managed by the release service, not the coordinator ([platform.md](platform.md)).

### Owner merges

The owner can send a project's change straight to main, for example to build the foundation of a new tool before miners work on it ([D59](decisions/0059-direct-merges.md)). `miner merge` sends it ([Miner](#miner)), and a thread in the coordinator makes the queued merges one at a time, oldest first:

1. **Check.** The change must keep to the project's tool directory, with no dependency, protected or binary file, apply on main as it is now, and build in the sandbox. Nothing else runs: no lint or other static gate, no validation test or benchmark as a gate, no validator and no winner check. A change that fails is `refused` with the harness's error code and message, and main stays as it was. A check that could not run runs once more.
2. **Merge.** The change becomes one commit on main, authored by `Owner`, whose message ends with `Owner-merge: <id>`. If main moved in another project during the check, the commit is moved onto it; if it moved in the same project, the change is checked again. The mirror pushes main to the public repository and the releaser publishes it to staging, as after any merge.
3. **Record.** The coordinator reads main's own validation test outcomes for the project at the commit. Whatever passes and was not listed yet is listed as met and fixed in `GET /v1/spec`, also when an earlier push of the owner's brought it: a push alone is not counted. When something listed no longer passes, the tests also run on the commit before, and what passed there is open again. The ledger gets one `control` record with the action `owner_merge` ([incentives.md](incentives.md#the-ledger)). If this step fails, the merge stands and the step is tried again after 10 minutes, then after twice as long each time, up to 6 hours; the owner page says why it waits.

An owner merge is no submission: it has no score, earns no weight and gets no winner check, so it has no security review until the [staging review](#the-staging-review) before production. Validators replay scores from the ledger as before, and the `control` record changes nothing they compute. A paused project still takes an owner merge, since a pause stops miners' submissions only. A round that is being evaluated keeps the main it started on; its winner is checked on main as it is when it merges, as after any other change to main.

The sandbox here cannot run a native project's tests, so nothing counts what it meets. The owner measures it on the development sim and sends the result, which `GET /v1/spec` then lists; the ledger gets a `control` record with the action `count`. It opens nothing again. From `subnet/`:

```sh
uv run openware-devsim acceptance run --project audio-editor-native --commit staging > outcomes.txt
uv run miner count --project audio-editor-native --outcomes outcomes.txt --reason "measured on the development sim"
```

A merge that was running when the coordinator stopped is queued again at the next start, and one that had already reached main is found there by its `Owner-merge:` line and not made twice. With `OPENWARE_EVIDENCE_SCRIPT` set, no sandbox stage runs and the outcomes come from the markers in the trees, as in every loop test. Code: [`owner_merges.py`](../subnet/coordinator/src/openware_coordinator/owner_merges.py).

### Security reviews

The AI model reviews changes against [`product/audit-rubric.md`](../product/audit-rubric.md) at two points, so no change reaches users unreviewed. Each review sends the change to the model 3 times. Its severity is the median of each run's highest finding, and its findings are those of a run at that severity. A change longer than 120,000 characters is reviewed in parts, cut between files where they fit: the severity is then the highest of the parts, and a part the model gave no valid reply for fails the review as a whole. Only high and critical findings block anything; medium and low findings are shown on the owner page. The model reads each changed file's diff followed by the whole file after the change, so a change that connects code merged earlier to file content is judged with that code in view. The tool's own tests (`tools/<tool>/tests/` and `*.test.ts` files) are named but not shown, since no user receives them and no shipped code may import them. When no run gives a valid reply, the model reviews a known clean change once: if it answers that one, the change itself kept the review from answering, which is a critical finding; if not, the model is at fault and the review could not run. Code: [`review.py`](../subnet/harness/src/openware_harness/review.py).

#### The winner check's review

The last step of the [winner check](validation.md#the-winner-check), run only once everything else in it passed: the winner's change, rebased onto main. Each high or critical finding is a high issue, so the winner is not merged, loses the penalty for a high issue and the next best submission goes through the check. A model that cannot be reached, or gives no valid reply, is a check that could not run: it runs once more, and then the project merges nothing that round and nobody is penalised. When the model fails on one submission but still answers for a known clean change, the fault lies in what that submission holds: it is passed over for this round without a penalty, and the next best goes through the check. Without an AI model set, the review is skipped. The owner page lists every review under **Security review**, with whether the winner merged. Validators never run it: validation stays code.

#### The staging review

Once before each scheduled promotion, so once a day on the default schedule, however often staging changes in between. In the 12 hours before it, a thread in the coordinator takes each tool whose staging build differs from production's, reviews it and stores the verdict with the release service: `held` for a high or critical finding, `passed` otherwise. The promotion then takes the staging release that was reviewed, also when staging has moved on since; later builds wait for the next one.

A tool the model passes then has the whole [interface check](validation.md#the-winner-check): every control and shortcut in every browser and on the phone, where a round's winner was only checked for [what it changed](validation.md#what-a-winner-is-checked-for). What fails on staging is run on production's commit too. Anything that works there and not on staging, and any new security finding, holds the tool; a new accessibility violation is listed and holds nothing. A tool production does not have yet has nothing to compare with, so its failures hold nothing. The check takes over half an hour for a large tool. It takes a lane of the machine like a merge check, so the two wait for each other, and one that could not run runs again 10 minutes later.

The model reads only what changed in the project's paths since the tool's last review, or since production without one. A file with a high or critical finding is read again with all its changes since production once anything in the tool changes, so a small edit cannot make an old problem look settled. When nothing changed, the last result stands and the model is not asked. What each review read up to is kept in `staging-reviews.json` in the coordinator's work folder; a lost file is made again from the reviews the release service still shows, or by reading everything since production. A tool whose own files did not change passes without a model call, and the Openware app, the owner's own program, passes unreviewed. The release service's scheduled promotion takes a tool's new build only once its review passed; a held or waiting tool stays at the build production has, and every other tool is promoted as usual ([platform.md](platform.md#release-flow)). **Promote now** on the owner page sends staging to production as it is. A review that could not reach the model runs again 10 minutes later. With the schedule off, nothing is reviewed. Code: [`staging_review.py`](../subnet/coordinator/src/openware_coordinator/staging_review.py).

#### The AI model

The owner sets the AI model on the owner page of the subnet site, under **AI model**. Both security reviews use it, and nothing else in the subnet uses a model: the screener, validation, validators and miners need none.

| Field | What it is |
| --- | --- |
| Endpoint style | **OpenAI-compatible**: chat completions, sent to `<URL>/chat/completions`. **Anthropic-compatible**: the Messages API, sent to `<URL>/v1/messages` through Anthropic's SDK, streamed. Any model works with either style, as long as its provider offers that style. |
| Endpoint URL | The part of the address before `/chat/completions` or `/v1/messages`. Empty with the Anthropic style means Anthropic's API. |
| Model | The model name the provider uses. |
| API key | Sent to the endpoint and nowhere else. An Anthropic-style endpoint needs one; an OpenAI-compatible one without a key, such as a local server, is sent none. Left empty, the saved key is kept, unless the style or URL changed: a saved key is never sent to another endpoint. |
| Request settings | Optional JSON merged into every request. With the Anthropic style each request has `max_tokens` 32000 and adaptive thinking unless a setting replaces them; a setting of `null` removes one, for an endpoint that does not accept it. |

Saving sends the model one short request with these settings, and saves them only if it answers. The coordinator keeps them in `audit-model.json` in its work folder (`OPENWARE_COORDINATOR_WORK`), readable by its own user only. They are not in the database, so the key is in no backup, and the page never gets the key back, only its last 4 characters. Each audit pass reads the file again, so a change applies without a restart. Code: [`audit_model.py`](../subnet/coordinator/src/openware_coordinator/audit_model.py), [`model/`](../subnet/harness/src/openware_harness/model).

## Indexer

```sh
uv run openware-indexer   # reads OPENWARE_DATABASE_URL, OPENWARE_CHAIN_URL, OPENWARE_NETUID, OPENWARE_INDEXER_START_BLOCK
```

It follows finalized blocks and needs the state of each block it reads, so it must run close to the head. With each block it records the block's time, and the coordinator starts a closed round only once that time has passed the round's close: while the indexer is stopped or behind, rounds wait, and the coordinator's log says so. On an empty database it starts at `OPENWARE_INDEXER_START_BLOCK` (`-1`, the default, is the current block) and first records the neurons that hold a UID at the block before, so miners and validators registered earlier are known without replaying the chain. A node prunes old state, so a start block more than a few minutes old, or downtime longer than the node's pruning window, needs an archive node.

## Validator

```sh
uv run openware-validator   # OPENWARE_COORDINATOR_URL, OPENWARE_CHAIN_URL, OPENWARE_NETUID, OPENWARE_REPO_URL,
                         # OPENWARE_VALIDATOR_DEV_URI or OPENWARE_VALIDATOR_WALLET_*, OPENWARE_VALIDATOR_STATE
```

The validator keeps a mirror of the repository, its verified copy of the ledger, and the submissions it has reported, in `OPENWARE_VALIDATOR_STATE`. It refuses to evaluate any task whose keys or digests differ from the chain's reveal, or whose bundle is for another project than the task. The harness needs Docker ([harness.md](harness.md)) and no model. The validator signs with its hotkey only: its wallet folder needs the hotkey file and `coldkeypub.txt`, never the coldkey.

Each pass first brings its copy of the ledger up to date and sets weights for newly finalized rounds, then posts reports and evaluates open tasks; a failure in one half does not stop the other. After a failed pass it waits twice as long before the next, up to a minute. A round's main that the repository does not hold yet is waited for the same way, with a warning in place of an error: the coordinator pushes main there a few seconds after the ledger names it.

- **Reports.** A signed report is written to `reports/` in the state directory before it is posted and removed once the coordinator has answered for good. A post that fails for a reason that can pass (the coordinator is unreachable, answers with a server error, or finds the request's signature too old because the clocks differ) is repeated on the next pass, without evaluating the submission again, and nothing new is evaluated until it goes through. A report the coordinator refuses for good (400, 403, 404, 409 or 413) is logged and dropped.
- **Ledger.** The whole ledger is fetched and verified before weights are set, however many pages it takes. Each finalized round is checked against its published reports once; the corrections the check found are kept in `state.json`, the reports are not. A round is checked again when a later record carries its number.
- **State files.** `state.json`, `ledger.json` and the held reports are replaced in one step, so a kill or power loss leaves whole files. A `ledger.json` that cannot be read is fetched and verified again. A `state.json` that cannot be read stops the validator: it holds which seals were verified against the chain, and the chain keeps only each hotkey's last 10 reveals.

| Variable | Holds |
|---|---|
| `OPENWARE_HARNESS_CACHE` | Base builds and the staged harness source. Default `~/.cache/openware-harness`. |
| `OPENWARE_VALIDATOR_WORK` | Scratch space for evaluations. Default: `validator-work` in the cache. Set it when several validators share one cache. |
| `OPENWARE_PARALLEL` | How many submissions are evaluated at once ([Side by side](#side-by-side)) |
| `OPENWARE_BENCHMARKS`, `OPENWARE_BENCH_INPUTS` | As for the coordinator |
| `OPENWARE_EVIDENCE_SCRIPT` | As for the coordinator: a test switch. Never set in production. |

### Side by side

The validator tests several projects at once, one submission of each, and the coordinator merges several at once. `OPENWARE_PARALLEL` sets how many. Without it, the number is what the machine has room for: each evaluation may use `limits.cpus` cores and `limits.memory_mb` of memory ([`product/scoring.yaml`](../product/scoring.yaml)), so a server with 16 cores and 32 GB runs four.

Each evaluation has its own work folder (`lane-0`, `lane-1` and so on) and its own processor cores, so benchmarks can run beside other evaluations. When the setting asks for more than the machine has cores for, the evaluations share all of them, and their timings get less exact. When the coordinator and a validator share a server, each counts the whole machine: set a lower number for both.

A validator stops evaluating as soon as the round closes. It learns that from a refused report, or by asking every 30 seconds.

### Running in a container

The coordinator, validator and releaser image ([`subnet/Dockerfile`](../subnet/Dockerfile)) includes the Docker CLI. The harness starts its sandbox containers through the host's Docker daemon:

- Mount the host's `/var/run/docker.sock`.
- Mount the harness cache and work directories at the same path inside the container as on the host. The daemon resolves sandbox bind mounts on the host, so the paths must match.

Access to the Docker socket gives the container control of the host's Docker daemon. The coordinator and validator images run owner code only; submitted code runs in the sandbox containers, without that access.

## Releaser

```sh
uv run openware-releaser   # OPENWARE_REPO_URL, OPENWARE_RELEASE_API, OPENWARE_RELEASE_TOKEN,
                        # OPENWARE_RELEASER_STATE, OPENWARE_HARNESS_CACHE
```

The releaser keeps a mirror of the repository in `OPENWARE_RELEASER_STATE` and polls main every `OPENWARE_RELEASER_INTERVAL` seconds (default 15). For each new commit, it builds main as the harness builds its base, uploads the tool builds that changed to the release service at `OPENWARE_RELEASE_API`, and publishes the staging release. It runs in the same image as the coordinator and needs the same Docker access, but no wallet. `--once` releases main once and exits. See [platform.md](platform.md).

Build output is written by build-time code in the sandbox and read outside it, so the releaser reads only `tools/<id>/dist` inside its clone and refuses output that holds a link or anything else that is not a folder or a regular file. A tool whose output is refused, by the releaser or by the release service (400, 404 or 413), stays at the build staging already has, or is left out when staging has none; the other tools are released and the log names the tool. Any other failure fails the whole attempt. The same commit is then tried again after 30 seconds, doubling up to 10 minutes; a new commit on main is tried at once, and an unreachable release service on the next poll.

## Updater

```sh
uv run openware-updater run                   # validators: OPENWARE_COORDINATOR_URL, OPENWARE_CHAIN_URL, OPENWARE_NETUID,
                                           # OPENWARE_UPDATER_COMPOSE_DIR, OPENWARE_UPDATER_STATE
uv run openware-updater sign <image@digest>   # owner: OPENWARE_OWNER_WALLET_* or OPENWARE_OWNER_DEV_URI
uv run openware-updater publish release.json  # owner: OPENWARE_COORDINATOR_URL, OPENWARE_ADMIN_TOKEN
```

An image release is `{image, weights_version, created_at}`, signed by the subnet owner hotkey over the SHA-256 of its canonical JSON ([`images.py`](../subnet/shared/src/openware_shared/images.py)). The image must be pinned by digest. `run` reads the owner hotkey from the chain, checks the newest release at `GET /v1/image`, refuses one older than the release it applied, pulls the image and recreates the `validator` service of the Compose project in `OPENWARE_UPDATER_COMPOSE_DIR` with `OPENWARE_IMAGE` set to it. It restores the applied image if the service runs anything else, also when the published release cannot be fetched, verified, pulled or started. `OPENWARE_UPDATER_SERVICE` names another service than `validator`, and `OPENWARE_UPDATER_INTERVAL` sets the seconds between checks (default 60). See the [validator guide](guides/validator.md#updates).

`sign` and `publish` run on the owner's machine and read their variables from `subnet/.env.local`, as the harness does ([harness.md](harness.md#settings-file)); variables already set take precedence. `sign` uses the owner hotkey only and needs the wallet's `coldkeypub.txt`, not its coldkey.

## Miner

```sh
uv run miner spec                                      # open criteria and the current round
uv run miner check --project press               # the whole harness on your working tree
uv run miner submit --project press --project slides
uv run miner status
uv run miner merge --project press --reason "Foundation"   # the owner only
```

`check` and `submit` build the same patch for a project: the working tree against where the branch left `origin/main` (`--main` names another ref), or against the commit `--base` names, limited to the project's tool directory. The manifest a submission carries holds the project and that base commit, and the commands write it. `check` lists changed paths outside that directory, which a submission never carries.

`submit` seals one such patch per project, uploads every blob, and makes one commitment. It reads the open round again before the commitment, and stops when the round has closed or closes within 20 seconds, so a commitment never lands late. A second `submit` in the same round replaces the first with everything it sent. No command unlocks the coldkey: the hotkey signs everything, and `submit` and `status` need its file and `coldkeypub.txt`. Network options: `--coordinator`, `--chain`, `--netuid`, and either `--wallet-name` with `--wallet-hotkey`, or `--dev-uri` on a local chain. Without them the values come from `subnet/.env.local`: `OPENWARE_COORDINATOR_URL`, `OPENWARE_CHAIN_URL`, `OPENWARE_NETUID`, and `OPENWARE_MINER_WALLET_NAME` with `OPENWARE_MINER_WALLET_HOTKEY`, or `OPENWARE_MINER_DEV_URI` ([miner guide](guides/miner.md#set-up)).

`merge` is the owner's command. It builds the same patch for one project and sends it to the coordinator as an [owner merge](#owner-merges), with the admin token. It then waits, for `--wait-minutes` (60 unless you say otherwise), and prints the commit and the criteria and bugs that main meets or no longer meets, or why the change was refused; it exits with 0 only when the change merged. The coordinator goes on with a merge the command stopped waiting for, and the subnet site's owner page lists it. `merge` reads `OPENWARE_COORDINATOR_URL` and `OPENWARE_ADMIN_TOKEN` from `subnet/.env.local` and needs no wallet. Options: `--base`, `--repo`, `--main`, `--coordinator` and `--reason`, which goes into the commit message and the ledger.

## Which test to run

Run the cheapest test that exercises a change. The full loop is for phase sign-off.

The loop tests run on SQLite. Set `OPENWARE_TEST_DATABASE_URL` to a throwaway Postgres server, such as `postgresql+psycopg://postgres:test@127.0.0.1:5432/postgres`, to run them on the database production uses. Each test makes its own database there.

| Change | Test, from `subnet/` | Time |
|---|---|---|
| Coordinator, validator, round logic or owner merges | `uv run pytest -m loop`, then `uv run pytest` | A few minutes |
| Harness stages, sandbox or recipes | `uv run pytest -m docker e2e/test_recipes.py -k <recipe>` | A few minutes per recipe |
| Chain, commitments, services wiring | `OPENWARE_E2E_ROUNDS=5 uv run pytest -m e2e e2e/test_round_loop.py` | About 5 minutes |
| Services running the real harness together | `OPENWARE_FULL_STEPS=1 uv run pytest -m full e2e/test_full_loop.py -s` | About 15 minutes |
| Releaser, platform Workers or the release service | `uv run pytest releaser/tests` and `pnpm --filter @openware/releases test`, then `uv run pytest -m full e2e/test_platform.py -s` | Seconds, then about 20 minutes |
| Deployment files, guides, the updater or image releases | `uv run pytest updater/tests chain/tests && uv run pytest -m loop coordinator/tests/test_publishing.py`, then `uv run pytest -m e2e e2e/test_operations.py -s` | Seconds, then about 5 minutes |
| `openware-subnet` or `product/chain.yaml` | `uv run pytest chain/tests`, then `uv run pytest -m chain chain/tests` on its own local chain | Seconds, then about 2 minutes |
| Phase sign-off | The scripted loop, the full loop at its defaults, the platform test and the operations test | About 15, 40, 20 and 5 minutes |

## Local chain and end-to-end test

`openware_chain.localnet.bootstrap` creates a subnet on a local development chain with fast settings: weights in plain text, no weight rate limit, tempo 20. It then funds, registers and stakes the given validator and miner keys.

```sh
cd subnet
uv run pytest -m e2e e2e/test_round_loop.py
```

The test starts [`e2e/docker-compose.yml`](../subnet/e2e/docker-compose.yml): the local chain (pinned by digest), Postgres, the coordinator, the indexer and two validators, built from [`subnet/Dockerfile`](../subnet/Dockerfile). Three scripted miners run 20 consecutive rounds (`OPENWARE_E2E_ROUNDS` sets fewer, at least 5, and `OPENWARE_E2E_ROUND_SECONDS` longer rounds for a busy machine) on the PDF toolkit and the example tool, with parallel merges, carry-over, a resubmission and a conflict. The test checks the ledger and that both validators set matching weights. The harness runs with scripted evidence, so no builds or browsers run: each generated change says what it meets with `// meets: <id>` lines in its code. Blobs are kept in a shared directory. Set `OPENWARE_E2E_KEEP=1` to leave the stack running.

The chain fetches drand pulses from public drand endpoints, so the chain container needs outbound internet access.

### Full mode

```sh
cd subnet
uv run pytest -m full e2e/test_full_loop.py -s
```

The same stack with [`e2e/docker-compose.full.yml`](../subnet/e2e/docker-compose.full.yml) layered over it: the coordinator and validators run the real harness through the host's Docker daemon. The repository is the whole working tree with a slower round clock.

Three simulated miners submit real PDF toolkit changes through `submit`. Each change comes from a recipe in [`e2e/submissions/`](../subnet/e2e/submissions): the files a miner writes, applied to main as it is at that moment and diffed into a patch ([`e2e/miners.py`](../subnet/e2e/miners.py)). Each recipe that runs on the starter brings the document workspace the PDF features build on. The recipes' interface runs every command through the tracked session, as the winner check requires of a tool that meets a criterion ([validation.md](validation.md#controls-the-winner-check-can-use)). The steps cover two such changes competing for one merge, a submission the screener stops, carry-over, a replaced commitment, a carry-over that conflicts with a merge, and a miner resubmitting its work on the new main, which merges.

The test checks the Phase 4 exit criteria: real changes merge through the winner check, the merged tool builds, passes its unit tests and meets the merged criteria by the validation tests, validator scores agree within 10% of the median, and validators pick the same winner. It writes the measurements to `summary.json` in the test's scenario directory. It runs both steps, which cover every event above, in about 40 minutes; `OPENWARE_FULL_STEPS=1` runs only the first. It runs on this machine only, never on CI runners.

[`e2e/test_platform.py`](../subnet/e2e/test_platform.py) adds [`e2e/docker-compose.platform.yml`](../subnet/e2e/docker-compose.platform.yml): the site and tools Workers under Cloudflare's local runtime, on host ports 4173 and 4174, and the releaser. One simulated miner's change merges; the test checks the Phase 5 exit criteria: the merge reaches staging with no manual step and the updated tool loads in the shell, a scheduled promotion moves it to production, and a rollback restores the previous production in one step. It needs Node, the repository's `node_modules` and Playwright's Chromium on this machine.

### Operations

```sh
cd subnet
uv run pytest -m e2e e2e/test_operations.py -s
```

The Phase 6 exit criteria, following the guides as written. [`e2e/docker-compose.operations.yml`](../subnet/e2e/docker-compose.operations.yml) starts the local chain, an S3-compatible store (RustFS, standing in for R2) and a container registry. The owner then builds and pushes the image and starts [`subnet/deploy/owner`](../subnet/deploy/owner); a validator sets up [`subnet/deploy/validator`](../subnet/deploy/validator); a miner clones the public repository and fixes a bug listed in the spec. The command blocks the guides mark with `<!-- test: name -->` run as written, with a value in place of each `<placeholder>` a block names, and the test fills each `.env` with a value for every key its `.env.example` lists. It checks that the bug fix merges and closes the bug, that the validator reports and sets weights, and that a second owner-signed image rolls out through the updater and the updated validator keeps setting weights. The harness runs with scripted evidence, the audit with a scripted reply, and every guide block has a time limit, so a stuck step fails with its output. It builds the image twice and runs on this machine only.

[`e2e/test_recipes.py`](../subnet/e2e/test_recipes.py) runs each recipe through the full harness without the chain or services. It checks that the validation tests newly pass for the criteria the recipe meets, that the recipe built to fail fails with its intended code, that one winner passes the winner check in every browser, and that an owner merge's check runs the build alone (`-k owner_merge`, about 5 minutes).

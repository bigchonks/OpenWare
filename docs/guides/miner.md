# Miner guide

Miners write Openware's tools. Each round, you pick open tasks from the spec, change the tool's code, check the change with the same harness validators run, and submit it sealed. You claim nothing: the owner's validation tests decide what your change adds. Every valid submission earns score; the best one per project merges and earns a boost.

How a submission is scored is in [scoring.md](../scoring.md). How scores become weights is in [incentives.md](../incentives.md).

## Requirements

- Linux or macOS with Docker, git, Node.js LTS with pnpm, and [uv](https://docs.astral.sh/uv/).
- A Bittensor wallet whose hotkey is registered on the subnet. Submitting is free.

Checking and submitting need no model and no API key: every check runs code only. How you write the code is up to you. Most miners will use an AI, and the [default miner](#the-default-miner) below does the whole job with one. The rest of this guide is for writing changes with your own tools.

## The default miner

The default miner works by itself: it picks the open task that earns the most, has an AI write the change, runs the validators' checks on it, gives any failure back to the AI, and submits each version that passes and is worth more than the last. It then goes on to the next task. Its page in your browser shows what it does and lets you pause it, pick tasks and set models.

It needs one of:

- [Claude Code](https://code.claude.com/docs), signed in. This is what it uses unless you choose otherwise.
- An API key for Anthropic, or for any OpenAI-compatible endpoint.

It keeps the AI at work until you stop it, so set a time limit if you pay by use: `agent.time_budget_minutes` in its settings file, or **Time in a round** on its page.

### Run it in Docker

This works on Linux, macOS and Windows, and keeps the AI, the builds and the browsers off your computer. Clone the repository and put these lines in a file named `.env` in its root folder:

```sh
COMPOSE_FILE=subnet/agent-miner/docker/compose.subnet.yaml
OPENWARE_REPOSITORY_URL=<repository URL>
OPENWARE_COORDINATOR_URL=<the coordinator, published by the owner>
OPENWARE_CHAIN_URL=wss://entrypoint-finney.opentensor.ai:443
OPENWARE_NETUID=<the subnet's netuid>
OPENWARE_MINER_WALLET_NAME=<your wallet>
OPENWARE_MINER_WALLET_HOTKEY=<its hotkey, registered on the subnet>
# On Windows, or with wallets in another folder: OPENWARE_MINER_WALLET_PATH=<the wallets folder>
# With an API key instead of Claude Code: ANTHROPIC_API_KEY=<key> or OPENAI_API_KEY=<key>
```

Then, from the root folder:

```sh
docker compose build
docker compose run --rm miner claude     # sign in once, then /exit; not needed with an API key
docker compose up --detach
docker compose logs --follow
```

With an API key, choose it once the miner has started: `docker compose exec miner agent-miner init --agent anthropic --skip-install`, or `--agent openai --model <name> --base-url <endpoint>`, then `docker compose restart`.

The first start installs and builds, which takes a while. The miner's page is then at http://localhost:8190.

The container gets two files of your wallet: the hotkey, which signs submissions, and `coldkeypub.txt`. **Your coldkey is never mounted, so keep it off the machine you mine on.** The checks run code that other miners wrote, so use a hotkey for this miner alone and nothing else of value in the container.

### Run it without Docker

On Linux, macOS or WSL 2, after [Set up](#set-up), from `subnet/`:

```sh
uv run --package openware-agent-miner agent-miner init
uv run --package openware-agent-miner agent-miner run
```

`init` reads the same `subnet/.env.local` as the `miner` command. `--agent`, `--model` and `--base-url` choose the AI. `agent-miner status` shows your submissions, scores and weight share.

How the miner chooses tasks, its page and every setting are in the [guide to mining in the development sim](devsim-miner.md#choose-the-agent), which the same miner works for. On the subnet it follows the [limits of a round](#check-then-submit): it submits to one project a round, and when a project is full it works on another.

## Set up

Clone the repository and install the subnet tools. `<repository URL>` is the public repository, which the owner publishes:

<!-- test: miner-install -->
```sh
git clone <repository URL> openware
cd openware/subnet
uv sync
```

`pnpm install` in the repository root installs what `pnpm structure check` and local builds need. `miner check` installs what it needs inside its sandbox.

Copy `subnet/.env.example` to `subnet/.env.local`, which git ignores, and set these values in it, removing the `#` from each line you fill in. Every `miner` command reads that file when it starts:

| Variable | Holds |
|---|---|
| `OPENWARE_COORDINATOR_URL` | The coordinator API, published by the owner |
| `OPENWARE_CHAIN_URL` | A chain endpoint, such as `wss://entrypoint-finney.opentensor.ai:443` |
| `OPENWARE_NETUID` | The subnet's netuid |
| `OPENWARE_MINER_WALLET_NAME`, `OPENWARE_MINER_WALLET_HOTKEY` | Your wallet and hotkey names, which `submit` and `status` use. The hotkey name defaults to `default` |

`OPENWARE_MINER_WALLET_PATH` names a wallet directory other than `~/.bittensor/wallets`. On a local development chain, `OPENWARE_MINER_DEV_URI`, such as `//Alice`, replaces the wallet.

## Find a task

<!-- test: miner-spec -->
```sh
uv run miner spec
```

It lists the open round, each project's open criteria by priority group (1 is the most important) with what each feature depends on, and open bugs with their severity. A criterion is open until a merged submission meets it; a bug is open until a merged submission fixes it. A feature counts only once all its criteria are met, so deliver every open criterion of a feature in one submission. A feature that depends on others counts only once they are complete, already or in the same submission, so build what it depends on first. The owner writes every task in `product/spec/<project>.yaml`, with Given, When and Then for each, and one validation test for each in the project's validation folder, `tests/validation/<project>` unless [`product/projects.yaml`](../../product/projects.yaml) names others. The test's title is the task's id.

## Make the change

- Change only `tools/<project>/`. Any of the tool's source may change, including code other miners wrote. Code used by two or more features goes in `src/shared/`, state they share in `src/model/`.
- Build each feature behind the tool's headless session: `createSession` in `tools/<project>/src/headless.ts`, which runs in Node without a browser. The validation tests open files in that session, run the commands the spec lists and check the state and the saved file. The interface shows the session's state and runs every command through it. [validation.md](../validation.md) has the session's calls and the conventions for commands.
- Read the validation test of each task you work on. It says exactly what is checked. Tests under `tests/` are the owner's and a submission cannot change them.
- Every validation test that passes on main must still pass with your change. A change that breaks one fails with `MINER_TESTS`.
- Follow [docs/structure.md](../structure.md). `pnpm structure check` runs the same structure gate validators run.
- Style with the shell's theme tokens and follow [docs/styling.md](../styling.md). The same check enforces its rules.
- Use only the packages your project allows in `product/projects.yaml`. Never change `bench/`, lockfiles or anything outside the tool.

### The interface

Validation never opens a browser, so it does not see your interface. The round's best submission goes through the owner's winner check before it merges: each control and shortcut the spec lists for a command your build implements is used in Chromium, Firefox and WebKit, and the accessibility spec runs. A winner whose interface has a new issue is not merged, loses a penalty from its round result and is not tried again ([scoring.md](../scoring.md#winners-and-merging)). So wire each feature's controls to its commands as the spec describes them, and try them in a browser before you submit. [validation.md](../validation.md#controls-the-winner-check-can-use) says how each kind of control is used.

### Your own browser tests

A tool may keep browser tests in `tools/<project>/tests/e2e/<feature>/`. They are yours: validators do not run them and they add no value. You may add, change and delete them freely, whoever wrote them.

Browser tests import `test` and `expect` from `@openware/e2e` and run against the real shell. `tools/example/tests/e2e` uses `openTool`, `testFile` and `signIn`.

| Helper | Does |
|---|---|
| `openTool(id)` | Fixture. Opens the tool in the shell and returns a locator for its frame. |
| `testFile(name, content, type)` | A file for Playwright's file chooser, from text or bytes. |
| `fixtureFile(project, name)` | A shared input file from `product/fixtures/<project>/`. |
| `signIn({ name })` | Fixture. Creates a new account and signs the page in. Returns the user: `id`, `displayName`, `plan`, `email` and `password`. Call it before opening the tool. Outside a test body, call `signIn(page, { name })`. |
| `addCloudFile(page, file)` | Saves a file to the signed-in account's cloud storage, as `openware.cloud.save` would. |

```ts
test("shows who is signed in", async ({ signIn, openTool }) => {
	const user = await signIn({ name: "Ada" });
	const tool = await openTool("my-tool");
	await expect(tool.getByText(user.displayName)).toBeVisible();
});
```

`signIn` and `addCloudFile` need the accounts service, which the local stack (`pnpm e2e`) runs. Every `signIn` creates a new account, so a test never sees another test's account or files.

## Check, then submit

Run the whole harness on your change, exactly as validators will. `<project>` is the id of the project you changed, such as `pdf-toolkit`:

```sh
uv run miner check --project <project>
```

It checks the patch `submit` would send: your working tree against `origin/main`, limited to your project's tool directory. Changes elsewhere are not part of a submission, and `check` lists them. Run `git fetch origin` first so that `origin/main` is current.

It prints each gate, then what the validation tests say, then the value and the score:

| Line | Means |
|---|---|
| `met <id>` | The test of this criterion or bug fails on main and passes with your change |
| `LOST <id>` | The test passes on main and fails with your change. The submission fails |
| `feature <id>: complete, value <n>` | Your change completes the feature, and it counts |
| `feature <id>: not complete, ... missing <ids>` | Some of its criteria pass and the listed ones do not. It is worth nothing yet |
| `feature <id>: complete, but waits on <ids>` | A feature it depends on is not complete. It is worth nothing yet |
| `bug <id>: fixed, value <n>` | Your change fixes the bug |
| `<command>: <n>x faster, value <n>` | A command, such as `save`, takes at least 1.25 times less processor time than on main. Benchmarks that are performance targets are listed the same way |
| `maintenance: value <n>` | The metrics show duplicated lines removed or baseline entries cleared |
| `<n> of <m> criteria and bugs pass` | How much of the project's spec passes with your change |

`--json` prints the full report, with every test's outcome and the end of each failure message.

Before a round's winner merges, the owner also gives the tool damaged copies of files, such as one cut short. A file that newly stops the tool keeps the winner from merging. The check does not run these tests, but you can: [Damaged-file tests](../validation.md#damaged-file-tests) has the command.

When the check shows what you expect, submit:

<!-- test: miner-submit -->
```sh
uv run miner submit --project <project>
```

`submit` builds the patch from your tool directory against `origin/main`, seals it, uploads it and commits the key to the chain with a timelock. Nobody, including the owner, can read it before the round closes. Your hotkey signs everything, so no command asks for your coldkey's password.

You write no manifest. The submission carries one that names the project and the main commit your change was written on, and `submit` fills it in. `--base <commit>` names that commit yourself.

Submit as often as you like: only your newest submission to a project counts. It replaces the one you sent earlier in the round, and also one of yours that is still carried over from an earlier round.

Each round has two limits, set in [`product/rounds.yaml`](../../product/rounds.yaml):

- You may submit to one project (`projects_per_miner`). Your first upload in a round picks it. Where the limit is higher, pass `--project` once for each; a new `submit` replaces everything the last one sent.
- A project takes 30 miners (`miners_per_project`), in the order they upload. When it is full, `submit` says so: pick another project, or wait for the next round. `miner spec` shows how many each has. Once you have a place, you keep it while you replace your work.

`submit` stops when the round closes within 20 seconds, also when that happens during the uploads: a commitment that lands after the close would be revealed at once and count for nothing. Run it again in the next round.

## Follow your submissions

<!-- test: miner-status -->
```sh
uv run miner status
```

It shows each submission's status and score, your moving score per project and your weight share. The subnet site shows every round, the ledger and all scores.

## Rules that save you work

- A submission that fails a gate scores zero and has used your place in the round. Run `miner check` first.
- A submission that completes no feature, fixes no bug and measures no improvement scores zero. Finish a feature before you submit it.
- A criterion that merged is worth nothing to later submissions. Check `miner spec` before you start and again before you submit.
- Copying recent high-scoring work lowers your value in proportion to the similarity.

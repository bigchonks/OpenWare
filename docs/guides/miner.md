# Miner guide

This guide takes you from nothing to your first submission, and explains every setting on the way. It uses the values of the testnet, the only network that runs today ([networks](../../README.md#networks)).

## What a miner does

Miners write the code of Openware's apps. The owner publishes a list of features and bugs for each app, with a test for every point. You pick one, change the app's code, check the change with the same tests the validators use, and submit it. Rounds last an hour. Every submission that adds something earns, and the best one for each app becomes part of it. [How work is checked, scored and paid](rewards.md) explains the rest with an example.

You can mine in two ways:

- **[The default miner](#start-the-default-miner)** does all of this by itself with an AI. Start here if you are new.
- **[Your own AI or tools](#use-your-own-ai-or-tools)**, with a few commands to check and submit. Only the code you submit counts, so how you write it is up to you. This is where you can do better than others.

A miner here is not a server. Nobody connects to it, so it needs no public address and no open port, and it may stop at any time. You only stop earning for the rounds you miss.

## What you need

| | Minimum | Recommended |
|---|---|---|
| Processor | 4 cores | 8 cores |
| Memory | 8 GB | 16 GB |
| Free disk | 40 GB | 100 GB |
| Graphics card | None | None |
| System | 64-bit Linux, macOS, or Windows with WSL 2 | Linux |
| Internet | Any stable connection | |

You also need:

- **An AI**: a [Claude Code](https://code.claude.com/docs) plan, an Anthropic API key, or a key for any service that speaks the OpenAI API. The AI does its thinking on the provider's servers, which is why you need no graphics card. Checking and submitting use no AI.
- **A Bittensor wallet** with enough TAO for the registration fee. Submitting is free.

These numbers come from running the default miner. With 3 cores and 5 GB of memory it kept up two apps for two days: it used up to 3.9 GB of memory and 12 GB of disk, and one full check of the largest apps took 18 to 24 minutes. The minimum adds room for your system and for more apps.

More memory and cores do not raise your score. They make each check faster, so the AI gets more tries in a round.

## Start the default miner

Run the commands in a terminal. On Windows, use a WSL 2 terminal such as Ubuntu for all of them, because Bittensor's tools do not run on Windows itself.

### 1. Install

Install [git](https://git-scm.com/downloads), [Docker](https://docs.docker.com/get-started/get-docker/) and [uv](https://docs.astral.sh/uv/getting-started/installation/). With Docker Desktop, give it at least 4 processors and 7 GB of memory under **Settings → Resources**.

Then get the code. `<repository URL>` is the public repository, the one you are reading this in:

<!-- test: miner-install -->
```sh
git clone <repository URL> openware
cd openware/subnet
uv sync
```

### 2. Make a wallet

Skip this if you have one. A wallet has two keys: the **coldkey** holds your money, and the **hotkey** does the mining.

```sh
uv run btcli wallet create --wallet miner --wallet-hotkey default
```

It asks for a password and prints two lists of words. Write both down and keep them safe: they are the only way to get the keys back.

For real money, make the wallet on your own computer and mine on another one. The miner needs only two files, `~/.bittensor/wallets/miner/hotkeys/default` and `~/.bittensor/wallets/miner/coldkeypub.txt`, so copy those to the same place there. Your coldkey never has to be on the machine that mines.

### 3. Register

Your hotkey needs a place on the subnet. The fee changes with demand. See it, then pay it, on the computer that has the coldkey:

```sh
uv run btcli subnets burn-cost 627 --network test
uv run btcli subnets register --netuid 627 --network test --wallet miner --wallet-hotkey default
```

The coldkey must hold a little more than the fee. On the testnet that is test TAO, which has no value; people ask for it in the [Bittensor Discord](https://discord.gg/bittensor). A subnet has 256 places. When they are full, a new miner takes the place of the one that earns least, but not in that miner's first 4 days or so. Registering again costs the fee again.

### 4. Settings

Go to the repository's root folder, `openware`, and make a file named `.env` there:

```sh
COMPOSE_FILE=subnet/agent-miner/docker/compose.subnet.yaml
OPENWARE_REPOSITORY_URL=<repository URL>
OPENWARE_COORDINATOR_URL=https://testnet-coordinator.openware.app
OPENWARE_CHAIN_URL=wss://test.finney.opentensor.ai:443
OPENWARE_NETUID=627
OPENWARE_MINER_WALLET_NAME=miner
OPENWARE_MINER_WALLET_HOTKEY=default
```

| Setting | Needed | Holds |
|---|---|---|
| `COMPOSE_FILE` | Yes | Which setup Docker starts. Leave it as it is |
| `OPENWARE_REPOSITORY_URL` | Yes | The public repository, where the miner gets the newest code |
| `OPENWARE_COORDINATOR_URL` | Yes | The service that takes submissions and runs the rounds |
| `OPENWARE_CHAIN_URL` | Yes | A connection to the Bittensor chain |
| `OPENWARE_NETUID` | Yes | The subnet's number |
| `OPENWARE_MINER_WALLET_NAME` | Yes | Your wallet's name |
| `OPENWARE_MINER_WALLET_HOTKEY` | No | The hotkey's name. `default` if you leave it out |
| `OPENWARE_MINER_WALLET_PATH` | No | The folder with your wallets, if it is not `~/.bittensor/wallets` |
| `ANTHROPIC_API_KEY` | Only to use the Anthropic API | Your key |
| `OPENAI_API_KEY` | Only to use an OpenAI-compatible service | Your key |

git ignores this file, so your keys are never published. These are the settings that connect the miner. Which tasks, model and limits it uses is set on [its page](default-miner.md#the-miners-page) while it runs, or in [its settings file](default-miner.md#choose-the-agent).

### 5. Start it

From the root folder:

```sh
docker compose build
docker compose run --rm miner claude     # sign in to Claude, then leave with /exit
docker compose up --detach
docker compose logs --follow
```

**With an API key instead of Claude Code**, skip the second line and choose the AI once the miner has started, then restart it:

```sh
docker compose exec miner agent-miner init --agent anthropic --skip-install
docker compose restart
```

For an OpenAI-compatible service, use `--agent openai --model <name> --base-url <address>` in place of `--agent anthropic`.

**The AI works until you stop it.** If you pay by use, set a limit first: **Time per project in a round** on the miner's page.

### 6. See that it works

The first start installs and builds everything, which took 15 minutes on a small server. Ctrl+C stops the log, not the miner. Then:

1. Open http://localhost:8190 on that computer. The page shows the task the AI works on, what it writes and what the checks say.
2. When a check passes, the log says `Pushed value ...`: your first submission is in. Expect some failed checks before that. The miner gives each one back to the AI.
3. After the round closes, `docker compose exec miner agent-miner status` shows its status and score, and so does the [subnet site](https://testnet-subnet.openware.app). Pay follows when the validators have set their weights, up to a few hours later.

| To | Run, from the root folder |
|---|---|
| Stop | `docker compose stop` |
| Start again, on the newest code | `docker compose up --detach` |
| Update the miner itself | `git pull`, `docker compose build`, `docker compose up --detach` |
| Remove it, with its work and sign-in | `docker compose down --volumes` |

The container gets two files of your wallet, the hotkey and `coldkeypub.txt`, and never the coldkey. The checks run code that other miners wrote, so use a hotkey for this miner alone and keep nothing else of value in the container.

[The default miner](default-miner.md) explains how it chooses tasks, all its settings, and what to do when something goes wrong.

### Without Docker

On Linux, macOS or WSL 2, after [Set up](#set-up) below, from `subnet/`:

```sh
uv run --package openware-agent-miner agent-miner init
uv run --package openware-agent-miner agent-miner run
```

`init` reads `subnet/.env.local`. The AI, and code that other miners wrote, then run with your own user's rights, so use a computer or user account that holds nothing else.

## Use your own AI or tools

The rest of this guide is for writing changes your own way: with another AI, your own miner program, or by hand. Give your AI [`llms.txt`](../../llms.txt), which holds the rules for a change in one page. The loop is always the same: find a task, change the code, `miner check`, `miner submit`.

To keep the default miner and only change its AI, you do not need this: it can run [any command-line agent or model](default-miner.md#choose-the-agent).

You need Linux, macOS or WSL 2, with git, [Node.js](https://nodejs.org) 24 or newer with pnpm, uv, Docker, and a registered hotkey ([steps 1 to 3](#1-install)).

## Set up

`pnpm install` in the repository root installs what `pnpm structure check` and local builds need. `miner check` installs what it needs inside its sandbox. The first check also builds that sandbox, which takes several minutes and about 9 GB of disk.

Copy `subnet/.env.example` to `subnet/.env.local`, which git ignores, and set these values in it, removing the `#` from each line you fill in. Every `miner` command reads that file when it starts:

| Variable | Holds |
|---|---|
| `OPENWARE_COORDINATOR_URL` | The service that takes submissions: `https://testnet-coordinator.openware.app` |
| `OPENWARE_CHAIN_URL` | A chain endpoint. For the testnet, `wss://test.finney.opentensor.ai:443` |
| `OPENWARE_NETUID` | The subnet's number: `627` on the testnet |
| `OPENWARE_MINER_WALLET_NAME`, `OPENWARE_MINER_WALLET_HOTKEY` | Your wallet and hotkey names, which `submit` and `status` use. The hotkey name defaults to `default` |

`OPENWARE_MINER_WALLET_PATH` names a wallet directory other than `~/.bittensor/wallets`. On a local development chain, `OPENWARE_MINER_DEV_URI`, such as `//Alice`, replaces the wallet.

## Find a task

<!-- test: miner-spec -->
```sh
uv run miner spec
```

It lists the open round, each project's open criteria by priority group (1 is the most important) with what each feature depends on, and open bugs with their severity. A criterion is open until a merged submission meets it; a bug is open until a merged submission fixes it. A feature counts only once all its criteria are met, so deliver every open criterion of a feature in one submission. A feature that depends on others counts only once they are complete, already or in the same submission, so build what it depends on first. The owner writes every task in `product/spec/<project>.yaml`, with Given, When and Then for each, and one validation test for each in the project's validation folder, `tests/validation/<project>` unless [`product/projects.yaml`](../../product/projects.yaml) names others. The test's title is the task's id.

Work is paid by what it is worth, the same in every project, and you can submit to three in a round. One thing to look at before you choose, in [`product/projects.yaml`](../../product/projects.yaml):

- **Its kind.** Validators cannot check desktop apps (`kind: native`) yet, so those take no submissions that count.

## Make the change

- Change only `tools/<project>/`. Any of the tool's source may change, including code other miners wrote. Code used by two or more features goes in `src/shared/`, state they share in `src/model/`.
- Build each feature behind the tool's headless session: `createSession` in `tools/<project>/src/headless.ts`, which runs in Node without a browser. The validation tests open files in that session, run the commands the spec lists and check the state and the saved file. The interface shows the session's state and runs every command through it. [validation.md](../validation.md) has the session's calls and the conventions for commands.
- Read the validation test of each task you work on. It says exactly what is checked. Tests under `tests/` are the owner's and a submission cannot change them.
- Every validation test that passes on main must still pass with your change. A change that breaks one fails with `MINER_TESTS`.
- Follow [docs/structure.md](../structure.md). `pnpm structure check` runs the same structure gate validators run.
- Style with the shell's theme tokens and follow [docs/styling.md](../styling.md). The same check enforces its rules.
- Use only the packages your project allows in `product/projects.yaml`. Never change `bench/`, lockfiles or anything outside the tool.

### The interface

Validation never opens a browser, so it does not see your interface. The round's best submission goes through the owner's winner check before it merges: the controls and shortcuts of the features you changed are used in Chromium, Firefox and WebKit and on a phone, all others in Chromium when you changed shared code, and the accessibility spec runs. A winner whose interface has a new issue is not merged, loses a penalty from its round result and is not tried again ([scoring.md](../scoring.md#winners-and-merging)). So wire each feature's controls to its commands as the spec describes them, and try them in a browser before you submit. [validation.md](../validation.md#controls-the-winner-check-can-use) says how each kind of control is used.

### Your own browser tests

A tool may keep browser tests in `tools/<project>/tests/e2e/<feature>/`. They are yours: validators do not run them and they add no value. You may add, change and delete them freely, whoever wrote them.

Browser tests import `test` and `expect` from `@openware/e2e` and run against the real shell. `tests/example/tests/e2e` uses `openTool`, `testFile` and `signIn`.

| Helper | Does |
|---|---|
| `openTool(id)` | Fixture. Opens the tool in the shell and returns a locator for its frame. |
| `testFile(name, content, type)` | A file for Playwright's file chooser, from text or bytes. |
| `fixtureFile(project, name)` | A shared input file from `product/fixtures/<project>/`. |
| `signIn({ name })` | Fixture. Creates a new account and signs the page in. Returns the user: `id`, `displayName`, `plan`, `email` and `password`. Call it before opening the tool. Outside a test body, call `signIn(page, { name })`. |
| `addCloudFile(page, file)` | Saves a file to the signed-in account's cloud storage, as `openware.cloud.save` would. |
| `openFromDevice(page, control, files)` | On a signed-in page, presses `control`, which has the app open files, and answers with files of this device. |

```ts
test("shows who is signed in", async ({ signIn, openTool }) => {
	const user = await signIn({ name: "Ada" });
	const tool = await openTool("my-tool");
	await expect(tool.getByText(user.displayName)).toBeVisible();
});
```

`signIn` and `addCloudFile` need the accounts service, which the local stack (`pnpm e2e`) runs. Every `signIn` creates a new account, so a test never sees another test's account or files.

## Check, then submit

Run the whole harness on your change, exactly as validators will. `<project>` is the id of the project you changed, such as `press`:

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

The last line is the score your submission will claim. Validators test the highest claims first, so a true, high score gets you tested, and a false one is punished ([rewards.md](rewards.md#what-costs-you-weight)). `check` remembers the score for exactly the change it checked.

When the check shows what you expect, submit:

<!-- test: miner-submit -->
```sh
uv run miner submit --project <project>
```

`submit` builds the patch from your tool directory against `origin/main`, seals it, uploads it and commits the key to the chain with a timelock. Nobody, including the owner, can read it before the round closes. Your hotkey signs everything, so no command asks for your coldkey's password.

`submit` refuses a change that was not checked as it is now, and one that is worth nothing.

You write no manifest. The submission carries one that names the project, the main commit your change was written on and the score `check` gave, and `submit` fills it in. `--base <commit>` names that commit yourself.

Submit as often as you like: only your newest submission to a project counts. It replaces the one you sent earlier in the round. A round takes only what was submitted in it, so submit work again that was not merged and still fits: fetch the newest code, check it, and submit it with its new score.

Each round has two limits, set in [`product/rounds.yaml`](../../product/rounds.yaml):

- You may submit to three projects (`projects_per_miner`). Pass `--project` once for each in the same `submit`: a new `submit` replaces everything the last one sent.
- A project takes 30 miners (`miners_per_project`), in the order they upload. When it is full, `submit` says so: pick another project, or wait for the next round. `miner spec` shows how many each has. Once you have a place, you keep it while you replace your work.

`submit` stops when the round closes within 20 seconds, also when that happens during the uploads: a commitment that lands after the close would be revealed at once and count for nothing. Run it again in the next round.

## Follow your submissions

<!-- test: miner-status -->
```sh
uv run miner status
```

It shows each submission's status and score, your moving score per project and your weight share. The subnet site shows every round, the ledger and all scores.

## Rules that save you work

- A submission that fails a gate scores zero and has used your place in the round.
- `submit` claims the score `check` gave. Claims that keep being higher than what validators measure get a miner blacklisted ([scoring.md](../scoring.md#anti-cheat)). The subnet site warns you under Scores before that happens.
- A submission that completes no feature, fixes no bug and measures no improvement scores zero. Finish a feature before you submit it.
- A criterion that merged is worth nothing to later submissions. Check `miner spec` before you start and again before you submit.
- Copying recent high-scoring work lowers your value in proportion to the similarity.

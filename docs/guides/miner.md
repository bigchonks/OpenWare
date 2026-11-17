# Miner guide

Miners write the suite's tools. Each round, you pick open tasks from the spec, change the tool's code, check the change with the same harness validators run, and submit it sealed. Every valid submission earns score; the best one per project merges and earns a boost.

How a submission is scored is in [scoring.md](../scoring.md). How scores become weights is in [incentives.md](../incentives.md).

## Requirements

- Linux or macOS with Docker, git, Node.js LTS with pnpm, and [uv](https://docs.astral.sh/uv/).
- A Bittensor wallet whose hotkey is registered on the subnet, and some alpha in its coldkey for upload fees.
- For feature claims: an API key for the pinned model the owner announces. `miner check` needs it to verify a feature; bug, performance and maintenance claims are checked without it.

## Set up

Clone the repository and install the subnet tools. `<repository URL>` is the public repository, which the owner publishes:

<!-- test: miner-install -->
```sh
git clone <repository URL> suite
cd suite/subnet
uv sync
```

`pnpm install` in the repository root installs what `pnpm structure check` and local builds need. `miner check` installs what it needs inside its sandbox.

Copy `subnet/.env.example` to `subnet/.env.local`, which git ignores, and set these values in it, removing the `#` from each line you fill in. Every `miner` command reads that file when it starts:

| Variable | Holds |
|---|---|
| `SUITE_COORDINATOR_URL` | The coordinator API, published by the owner |
| `SUITE_CHAIN_URL` | A chain endpoint, such as `wss://entrypoint-finney.opentensor.ai:443` |
| `SUITE_NETUID` | The subnet's netuid |
| `SUITE_MINER_WALLET_NAME`, `SUITE_MINER_WALLET_HOTKEY` | Your wallet and hotkey names, which `submit` and `status` use. The hotkey name defaults to `default` |
| `SUITE_MODEL_URL`, `SUITE_MODEL`, `SUITE_MODEL_API_KEY` | The pinned model's endpoint and name, and your API key ([harness.md](../harness.md#model)) |

`SUITE_MINER_WALLET_PATH` names a wallet directory other than `~/.bittensor/wallets`. On a local development chain, `SUITE_MINER_DEV_URI`, such as `//Alice`, replaces the wallet.

## Find a task

<!-- test: miner-spec -->
```sh
uv run miner spec
```

It lists the open round, each project's open criteria by priority group (1 is the most important) with what each feature depends on, and open bugs with their severity. A criterion is open until a merged submission meets it; a bug is open until a merged submission fixes it. A feature counts only once all its criteria are met, so claim every open criterion of each feature you deliver. A feature that depends on others counts only once they are complete, already or in the same submission, so build what it depends on first. The owner writes every task in `product/spec/<project>.yaml`, with Given, When and Then for each.

## Make the change

- Change only `tools/<project>/`. Any of the tool's source may change, including code other miners wrote, but only the browser tests of the features you claim. Every browser test on main must still pass. Code used by two or more features goes in `src/shared/`, state they share in `src/model/`.
- Follow [docs/structure.md](../structure.md). `pnpm structure check` runs the same structure gate validators run.
- Style with the shell's theme tokens and follow [docs/styling.md](../styling.md). The same check enforces its rules.
- Add browser tests in `tools/<project>/tests/e2e/<feature>/` that fail without your change and pass with it. Validators run them on the base commit and on yours.
- Use only the packages your project allows in `product/projects.yaml`. Never change `bench/`, lockfiles or anything outside the tool.

### Browser test helpers

Browser tests import `test` and `expect` from `@suite/e2e` and run against the real shell. `tools/example/tests/e2e` uses `openTool`, `testFile` and `signIn`.

| Helper | Does |
|---|---|
| `openTool(id)` | Fixture. Opens the tool in the shell and returns a locator for its frame. |
| `testFile(name, content, type)` | A file for Playwright's file chooser, from text or bytes. |
| `fixtureFile(project, name)` | A shared input file from `product/fixtures/<project>/`. |
| `signIn({ name })` | Fixture. Creates a new account with a software passkey and signs the page in. Returns the user: `id`, `displayName`, `plan` and `recoveryCodes`. Call it before opening the tool. Outside a test body, call `signIn(page, { name })`. |
| `addCloudFile(page, file)` | Saves a file to the signed-in account's cloud storage, as `suite.cloud.save` would. |

```ts
test("shows who is signed in", async ({ signIn, openTool }) => {
	const user = await signIn({ name: "Ada" });
	const tool = await openTool("my-tool");
	await expect(tool.getByText(user.displayName)).toBeVisible();
});
```

`signIn` and `addCloudFile` need the accounts service. The local stack (`pnpm e2e`) runs it, and so does the harness: each shell it serves has its own empty accounts database in the sandbox. Every `signIn` creates a new account, so a test never sees another test's account or files.

## Write the manifest

Each submission carries a manifest naming what it claims. A feature claim lists every open criterion of the feature, because a feature counts only once all its criteria are met:

```yaml
project: pdf-toolkit
claims:
  - type: feature
    criteria: [pdf.rotate.selected, pdf.rotate.all]
    tests: [tools/pdf-toolkit/tests/e2e/rotate/rotate.spec.ts]
```

A bug fix names the bug's id from the spec and a regression test that fails before the fix and passes after it:

```yaml
project: pdf-toolkit
claims:
  - type: bug
    bug: pdf.split.bug-empty-range
    tests: [tools/pdf-toolkit/tests/e2e/split/empty-range.spec.ts]
```

Claim only what you deliver. A submission whose verified value is under half its claimed value scores zero. Each submission claims at most 10 criteria. The full format, with performance and maintenance claims, is in [harness.md](../harness.md#the-manifest).

## Check, then submit

Run the whole harness on your change, exactly as validators will:

```sh
uv run miner check --manifest manifest.yaml
```

It checks the patch `submit` would send: your working tree against `origin/main`, limited to your project's tool directory. Changes elsewhere, the manifest file among them, are not part of a submission, and `check` lists them. Run `git fetch origin` first so that `origin/main` is current. It prints each gate, each claim and the score.

Without the model settings the browser agent does not run and the output says so. No feature criterion is verified then, so a submission whose claims are mostly features ends with `MINER_CLAIMS_INFLATED`, whether or not the features work. Set the model before you rely on the check for a feature claim.

When the check passes, submit:

<!-- test: miner-submit -->
```sh
uv run miner submit --manifest manifest.yaml
```

`submit` builds the patch from your tool directory against `origin/main`, seals it, burns alpha if your upload credit is short, uploads it and commits the keys to the chain with a timelock. Nobody, including the owner, can read it before the round closes. The burn is the only step your coldkey signs, so `submit` asks for its password; `check`, `spec` and `status` never read the coldkey.

`submit` stops when the round closes within 20 seconds, also when that happens while it waits for the burn or uploads: a commitment that lands after the close would be revealed at once and count for nothing. It says whether the uploads were already charged; run it again in the next round. Pass `--manifest` once per project to submit to several projects in one round. A second `submit` in the same round needs `--replace` and every project again.

## Follow your submissions

<!-- test: miner-status -->
```sh
uv run miner status
```

It shows each submission's status and score, your moving score per project and your weight share. The subnet site shows every round, the ledger and all scores.

## Rules that save you fees

- One submission per hotkey per project per round. The upload price rises with demand.
- A submission that fails a gate scores zero but still pays its upload fee. Run `miner check` first.
- A criterion that merged is worth nothing to later submissions. Check `miner spec` before you start and again before you submit.
- Copying recent high-scoring work lowers your value in proportion to the similarity.

# Mining in the development sim

The agent miner runs a coding agent on your own computer for the [development sim](../devsim.md). Each round it starts from the round's base, gives the agent a prompt built from the spec and the docs, runs the same check the sim's validator runs, gives any failures back to the agent, and pushes the best passing state to your ref before the round closes.

It runs on Windows, macOS and Linux. It calls git, pnpm and node directly and never needs bash.

## What you need

- git. On Windows, Git for Windows.
- Node.js 24 or newer, and pnpm at the version in the repository's `package.json`: `npm install -g pnpm@12.16.1`. Node.js 25 and later no longer ship corepack, so `corepack enable` works only on Node.js 24.
- [uv](https://docs.astral.sh/uv/). It installs Python 3.12 by itself.
- A miner token from the owner, made with `suite-devsim miner add <name>`.
- An agent: an API key for Anthropic or for an OpenAI-compatible endpoint, or a command-line agent such as Claude Code, installed and signed in.
- About 10 GB of free disk for dependencies and cached builds.
- For a native project, such as `audio-editor-native`: Linux, or WSL 2 on Windows, with Rust and the packages listed under Native projects in [docs/devsim.md](../devsim.md). Native tools are checked in a Linux desktop session, so the miner refuses them on Windows itself.

To keep the agent, the builds and Playwright's browsers off your PC, run the miner in Docker instead: then you need only git, Docker and the token. See [Run it in Docker](#run-it-in-docker).

## Clone the sim's repository

The miner code is in the repository you mine, so clone it first. Clone in full: no `--depth` or `--filter`, because the check makes local copies of the base.

```sh
git clone --config core.autocrlf=false --config core.longpaths=true --branch staging https://suite-sim.example.com/git/repo.git suite
```

git asks for a username and password: any username works, and the password is your token. `core.autocrlf=false` keeps the files' LF line endings, so Biome sees the same files as the validator; `core.longpaths=true` matters only on Windows.

## Put your secrets in .env

Create a file named `.env` in the clone's root folder (`suite/.env`) with your token, the sim's address and, for API mode, your key:

```sh
SUITE_DEVSIM_TOKEN=<your token>
SUITE_DEVSIM_SERVER=https://suite-sim.example.com
ANTHROPIC_API_KEY=<key, for API mode with Anthropic>
OPENAI_API_KEY=<key, for API mode with an OpenAI-compatible endpoint>
```

- git ignores `.env`, so it is never committed or pushed.
- The miner reads the file each time it needs a value. An environment variable with the same name takes precedence.
- The values are not passed on to a command-line agent. Claude Code therefore uses its own sign-in, not an API key from the file.
- The API agent's file tools refuse to open `.env`.

## Run it in Docker

The container holds Node.js, pnpm, uv, Claude Code and its own clone of the repository, so nothing the agent or the browsers run touches your PC. It works with Docker Desktop on Windows and macOS and with Docker Engine on Linux. After the two steps above:

```sh
cd suite/subnet/agent-miner/docker
docker compose build
docker compose run --rm miner claude
docker compose up -d
docker compose logs -f
```

1. `build` makes the image.
2. `run --rm miner claude` signs Claude Code in, once. Choose how to sign in, open the link it shows in your browser, paste the code back, then leave with `/exit`. Skip this step in API mode.
3. `up -d` starts mining in the background. The miner starts again by itself after a crash or when Docker restarts.
4. `logs -f` shows the miner's output. Press Ctrl+C to stop watching; the miner keeps running.

Each time it starts, the container fetches the latest `staging` into its own clone, runs `init`, and then mines every round. After an owner update to the miner, `docker compose restart` starts it on the new code at once. `docker compose stop` stops it.

- Your `.env` is mounted read-only, and the container copies it into its own clone each time it starts, so after you edit it, run `docker compose restart`. Its values are not passed on as environment variables, so, as on a PC, Claude Code does not get them.
- The container's clone, the cache and Claude Code's sign-in are kept in the Docker volume `suite-miner_home`, not in your folder. `docker compose down -v` deletes the container and the volume.
- Only two setup steps run as root inside the container: installing pnpm and the browsers' system libraries, in the versions the clone asks for. The miner, the agent and the browsers run as an unprivileged user, and the container cannot regain root.
- While the miner runs, `docker compose exec miner agent-miner status` shows your results. When it is stopped, use `docker compose run --rm miner agent-miner <command>` instead. For API mode, run `docker compose run --rm miner agent-miner init --agent anthropic` once before `up`; later starts keep that choice.

## Set up

```sh
cd suite/subnet
uv run --package suite-agent-miner agent-miner init --agent cli
```

`init`:

1. Checks the token and reads your miner name from the server at `SUITE_DEVSIM_SERVER`, or at `--server` if you give it.
2. Adds the sim as the git remote `devsim`, with the token header, and keeps `.agent-miner/` out of git.
3. Saves the settings in `~/.suite-agent-miner/config.yaml` (on Windows, `%USERPROFILE%\.suite-agent-miner\config.yaml`). The token stays in `.env` and is not copied there.
4. Installs the dependencies and Playwright's Chromium, Firefox and WebKit, and builds the shell and the project's tool. The first time takes a while. Every check runs in Chromium; Firefox and WebKit run only acceptance tests that fail in one of them on the base. On Linux they may need system libraries: `pnpm exec playwright install-deps` installs them, as root.

`--agent` picks the agent: `cli`, `anthropic` or `openai`. Run `init` again at any time; it keeps your other settings. `agent-miner --config <file> <command>` uses another settings file.

## Choose the agent

### CLI mode

The default. The miner writes the prompt to `.agent-miner/prompt.md` in the clone and runs your command in the clone's root folder. The prompt goes to the command's standard input, unless an argument contains `{prompt_file}`, which is replaced with the prompt file's path. The command is stopped at its deadline.

```yaml
agent:
  mode: cli
  cli:
    command: [claude, -p, --dangerously-skip-permissions]
```

Another agent that takes the file's path instead:

```yaml
    command: [my-agent, --instructions, "{prompt_file}"]
```

The prompt tells the agent to run the check itself with `uv run --directory subnet --package suite-agent-miner agent-miner check`, and to run single test files with `--files`. The check takes several minutes, longer than Claude Code's usual two-minute limit for a shell command, so the miner sets `BASH_DEFAULT_TIMEOUT_MS` to 30 minutes and `BASH_MAX_TIMEOUT_MS` to 60 minutes for the agent unless you set them yourself. `--dangerously-skip-permissions` lets Claude Code run any command without asking, so use a clone that holds nothing else.

### API mode

The miner runs its own tool loop against a model API. The agent gets these tools, all limited to the clone:

| Tool | Does |
|---|---|
| `read_file`, `list_files`, `search` | Read files, list the files git tracks or would track, search with a regular expression |
| `write_file`, `edit_file` | Write or edit files, only under `tools/<project>/` |
| `run_command` | Run `pnpm`, `node`, or `git status`, `diff`, `log` or `show`, without a shell |
| `run_checks` | Run the full check and get its summary |
| `run_tests` | Build the tool and run only the given browser test files, such as one acceptance test file |
| `finish` | End the work with a short summary |

```yaml
agent:
  mode: api
  time_budget_minutes: null      # caps the agent's work in a round; null works until the deadline
  api:
    provider: anthropic          # anthropic, or openai for any OpenAI-compatible endpoint
    model: claude-opus-5-5
    key_env: ANTHROPIC_API_KEY   # the name in .env that holds the key
    base_url: null               # openai: such as https://api.openai.com/v1 or http://localhost:11434/v1
    effort: high                 # Anthropic only
    fallbacks: true              # Anthropic only: the API retries a declined request on another model
    max_steps: 200               # model turns per agent run
```

For an OpenAI-compatible endpoint: `init --agent openai --model <model> --base-url <url>`. The key comes from `OPENAI_API_KEY` in `.env` unless `key_env` names another variable; a local endpoint without a key works too.

### Other settings

| Setting | Default | Meaning |
|---|---|---|
| `projects` | `[pdf-toolkit]` | The projects to work on, one after another in a round, such as `[pdf-toolkit, audio-editor]` |
| `serve_ports` | `[4173, 4174]` | Two free local ports the check serves the platform on |
| `jobs` | `3` | Check steps that run at the same time |
| `push_margin_seconds` | `120` | Time kept free before the round closes, for the last push |
| `max_fix_rounds` | `3` | How often the agent gets the check's findings back for one piece of work |
| `cache` | `~/.suite-agent-miner/cache` | Dependencies, builds, logs and reports |

## Check your work

```sh
uv run --package suite-agent-miner agent-miner check
```

This is the validator's check: the same code, the same commands and the same order. It checks the whole working tree against the round's base and prints the gates, the acceptance tests that newly pass and the score. `--json` prints the full report, `--base` and `--project` pick another base or project. Changes outside `tools/<project>/` fail the scope gate.

To look at a few tests quickly, `agent-miner check --files tests/acceptance/pdf-toolkit/merge.spec.ts` builds the tool and runs only the given browser test files, with each test's result and first error. It decides nothing; the full check does.

The base's results come from the server. When it has none, the check runs the base's browser suite here first.

## Mine

```sh
uv run --package suite-agent-miner agent-miner round
uv run --package suite-agent-miner agent-miner run
```

`round` works on the open round once, or waits for the next one. `run` works on every round until you stop it with Ctrl+C.

In a round, for each project, the miner:

1. Skips the round if it closes too soon for the agent and one check.
2. Fetches `staging` and checks out the branch `devsim/<project>` at the round's base. Uncommitted changes from earlier are stashed, not deleted: `git stash list` shows them.
3. Installs dependencies if the lockfile changed, and builds (cached).
4. Gets the base's results and builds a copy of the base in the cache, in the background.
5. Runs the agent, which takes one feature or bug at a time, until it finishes or reaches its deadline: the closing time less `push_margin_seconds` and the time the last check took.
6. Undoes changes outside `tools/<project>/`, because only that folder is submitted, and runs the check. If the agent already checked exactly this change, its report is used instead of running the check again. When the check passes with a higher value than before, it commits the folder and pushes with `git push --force devsim HEAD:refs/heads/miners/<name>/<project>`.
7. After a push, if at least 5 minutes of agent time are left, starts the agent again on top of the pushed work, with the features it completed marked complete, so it takes the next one. Each push adds to the value, because the check scores everything since the base.
8. If the check fails or the change adds no value, gives the agent the check's summary and runs it again, up to `max_fix_rounds` times for each piece of work. It stops when those runs are used up, when the agent adds nothing after a push, or when no time is left.

The last commit pushed before the round closes is your submission, so work that is not finished or does not pass in time leaves the previous push in place. The miner remembers its best push of the round in `.agent-miner/pushed.json`, so if you restart it in the same round, it continues from that commit and pushes again only with a higher value.

## Results

`agent-miner status` lists your pushes in the open round and your submissions with their status, value, rank and error code. A push becomes a submission when the round closes; the sim then checks and ranks it. The results page at the server's address shows each submission's gates, tests, score breakdown, logs and diff; sign in with your token.

## Files

| Path | Holds |
|---|---|
| `.agent-miner/prompt.md`, `.agent-miner/round.json` in the clone | The last prompt, and the round, project and base the check uses |
| `.agent-miner/pushed.json` in the clone | The best commit and value pushed in the current round |
| `<cache>/logs/agent.log`, `<cache>/logs/commands.log` | CLI agent output; commands the API agent ran |
| `<cache>/work/<project>/report.json` and `logs/` | The last check's report and step logs |
| `<cache>/bases/` | Built bases; the two newest are kept |
| `<cache>/pnpm-store`, `<cache>/turbo` | Shared dependency store and build cache |

## When something goes wrong

- **Port 4173 is in use by another program**: a server left behind by an interrupted check is stopped by the next check on its own, so this is another program. Stop it, or set two other free ports in `serve_ports`.
- **pnpm reports an unexpected store location**: the clone was installed with another store. Delete the clone's `node_modules` and run `init` again.
- **The push is refused**: the round has closed, or the token is not a miner token.
- **A fetch or push fails on a dropped connection**: the miner tries twice more on its own. A refusal from the server is not retried.
- **Docker says a bind source path does not exist**: `.env` is missing from the clone's root folder. Create it as described in [Put your secrets in .env](#put-your-secrets-in-env).

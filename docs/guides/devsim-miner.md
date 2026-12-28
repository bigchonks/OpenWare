# Mining in the development sim

The agent miner runs a coding agent on your own computer for the [development sim](../devsim.md). Each project has rounds of its own, on its own clock. The miner starts from a round's base, gives the agent a prompt built from the spec and the docs (the open features to work on now in full, the rest by name, to be read in the spec file), runs the same check the sim's validator runs, gives any failures back to the agent, and pushes each passing state that adds value to your ref. When your last submission to a project won its round and the owner's check kept it from merging, the miner asks the sim what the check found and puts it at the top of the agent's next task, to be fixed first. The work goes on through the project's later rounds while their base stays the same, so a round's close does not cut it short.

It runs on Windows, macOS and Linux. It calls git, pnpm and node directly and never needs bash.

## What you need

- git. On Windows, Git for Windows.
- Node.js 24 or newer, and pnpm at the version in the repository's `package.json`: `npm install -g pnpm@12.16.1`. Node.js 25 and later no longer ship corepack, so `corepack enable` works only on Node.js 24.
- [uv](https://docs.astral.sh/uv/). It installs Python 3.12 by itself.
- A miner token from the owner, made with `openware-devsim miner add <name>`.
- An agent: an API key for Anthropic or for an OpenAI-compatible endpoint, or a command-line agent such as Claude Code, installed and signed in.
- About 10 GB of free disk for dependencies and cached builds.
- For a native project, such as `audio-editor-native`: Linux, or WSL 2 on Windows, with Rust and the packages listed under Native projects in [docs/devsim.md](../devsim.md). Native tools are checked in a Linux desktop session, so the miner refuses them on Windows itself.

To keep the agent, the builds and Playwright's browsers off your PC, run the miner in Docker instead: then you need only git, Docker and the token. See [Run it in Docker](#run-it-in-docker).

## Clone the sim's repository

The miner code is in the repository you mine, so clone it first. Clone in full: no `--depth` or `--filter`, because the check makes local copies of the base.

```sh
git clone --config core.autocrlf=false --config core.longpaths=true --branch staging https://sim.openware.app/git/repo.git openware
```

git asks for a username and password: any username works, and the password is your token. `core.autocrlf=false` keeps the files' LF line endings, so Biome sees the same files as the validator; `core.longpaths=true` matters only on Windows.

## Put your secrets in .env

Create a file named `.env` in the clone's root folder (`openware/.env`) with your token, the sim's address and, for API mode, your key:

```sh
OPENWARE_DEVSIM_TOKEN=<your token>
OPENWARE_DEVSIM_SERVER=https://sim.openware.app
ANTHROPIC_API_KEY=<key, for API mode with Anthropic>
OPENAI_API_KEY=<key, for API mode with an OpenAI-compatible endpoint>
```

- git ignores `.env`, so it is never committed or pushed.
- The miner reads the file each time it needs a value. An environment variable with the same name takes precedence.
- The values are not passed on to a command-line agent. Claude Code therefore uses its own sign-in, not an API key from the file.
- The API agent's file tools refuse to open `.env`, and the commands it runs get an environment without the token and the model keys. Those commands run the repository's own code, which can read any file you can; see [API mode](default-miner.md#api-mode).

## Run it in Docker

The container holds Node.js, pnpm, uv, Claude Code and its own clone of the repository, so nothing the agent or the browsers run touches your PC. It works with Docker Desktop on Windows and macOS and with Docker Engine on Linux. After the two steps above:

```sh
cd openware/subnet/agent-miner/docker
docker compose build
docker compose run --rm miner claude
docker compose up -d
docker compose logs -f
```

1. `build` makes the image.
2. `run --rm miner claude` signs Claude Code in, once. Choose how to sign in, open the link it shows in your browser, paste the code back, then leave with `/exit`. Skip this step in API mode.
3. `up -d` starts mining in the background. The miner starts again by itself after a crash or when Docker restarts.
4. `logs -f` shows the miner's output. Press Ctrl+C to stop watching; the miner keeps running.

While it runs, the miner's page is at http://localhost:8190 on your computer. See [The miner's page](default-miner.md#the-miners-page).

Each time it starts, the container fetches the latest `staging` into its own clone, runs `init`, and then mines every project's rounds. After an owner update to the miner, `docker compose restart` starts it on the new code at once. The start script and the image come from this folder, so a change to them needs `git pull` in your clone first, then `docker compose build` and `docker compose up -d`. `docker compose stop` stops it.

- Your `.env` is mounted read-only, and the container copies it into its own clone each time it starts, so after you edit it, run `docker compose restart`. Its values are not passed on as environment variables, so, as on a PC, Claude Code does not get them.
- The container's clone, the cache and Claude Code's sign-in are kept in the Docker volume `openware-miner_home`, not in your folder. `docker compose down -v` deletes the container and the volume.
- Only two setup steps run as root inside the container: installing pnpm and the browsers' system libraries, in the versions the clone asks for. Root takes nothing from the clone but those two version numbers, runs only the image's own programs, and gets Playwright for the system libraries from the npm registry, so nothing the unprivileged user can change runs as root. The miner, the agent and the browsers run as that unprivileged user, and the container cannot regain root.
- While the miner runs, `docker compose exec miner agent-miner status` shows your results. When it is stopped, use `docker compose run --rm miner agent-miner <command>` instead. For API mode, run `docker compose run --rm miner agent-miner init --agent anthropic` once before `up`; later starts keep that choice.

## Set up

```sh
cd openware/subnet
uv run --package openware-agent-miner agent-miner init --agent cli
```

`init`:

1. Checks the token and reads your miner name from the server at `OPENWARE_DEVSIM_SERVER`, or at `--server` if you give it.
2. Adds the sim as the git remote `devsim` and keeps `.agent-miner/` out of git. The token header for the remote goes into `.git/agent-miner.config`, a file only you can read, which the clone's git config includes; `git fetch devsim` and `git push devsim` by hand use it too.
3. Saves the settings in `~/.openware-agent-miner/config.yaml` (on Windows, `%USERPROFILE%\.openware-agent-miner\config.yaml`). The token stays in `.env` and is not copied there.
4. Installs the dependencies and Playwright's Chromium, Firefox and WebKit, and builds the shell and the project's tool. The first time takes a while. The check itself runs no browser: its validation tests are code tests against the tool's headless session ([validation.md](../validation.md)). The browsers are for the tool's own browser tests, which the owner's winner check runs. On Linux they may need system libraries: `pnpm exec playwright install-deps` installs them, as root.

`--agent` picks the agent: `cli`, `anthropic` or `openai`. Run `init` again at any time; it keeps your other settings. `agent-miner --config <file> <command>` uses another settings file.

The [default miner's page](default-miner.md) explains the rest, which is the same here as on the subnet: [choosing the agent](default-miner.md#choose-the-agent) and every setting, [checking](default-miner.md#check-your-work) and [looking at](default-miner.md#look-at-your-work) the work, [several projects at once](default-miner.md#several-projects-at-once), [the miner's page](default-miner.md#the-miners-page), [its files](default-miner.md#files) and [what to do when something goes wrong](default-miner.md#when-something-goes-wrong).

## Mine

```sh
uv run --package openware-agent-miner agent-miner round
uv run --package openware-agent-miner agent-miner run
```

`round` works on one round of each ticked project, waiting for each to open, then stops. `run` works on every round until you stop it with Ctrl+C.

The miner asks the server every 15 seconds which rounds are open. Each ticked project starts as soon as its round opens and a slot is free, so one project can start while another is still at work, and a project whose round is evaluated or whose base is being tested does not hold up the others.

A project's work starts in one of its rounds and goes on through its later rounds while their base stays the same. The miner:

1. Fetches `staging`. If the project's last run left work in the tree on the round's base, it carries on from there; if it left work on an older base, the work moves onto the round's base (see below). Otherwise it checks out the branch `devsim/<project>` at the round's base, or the base itself in a project's copy. Uncommitted changes from earlier are stashed, not deleted: `git stash list` shows them.
2. Installs dependencies if the lockfile changed, and builds (cached).
3. Gets the base's results and builds a copy of the base in the cache, in the background.
4. Works through the project's tasks, one at a time. Features and bugs you picked come first, in your order: the agent is told to work on that task only, with a fresh session and the task's own model and effort. Without picks, or after them when the project lets it, the agent takes the open feature or bug worth the most. The agent runs until it finishes, or until its time limit if you set one. It is told when the round closes, and that work passing after that goes into the next round.
5. Undoes changes outside `tools/<project>/`, because only that folder is submitted, and runs the check. If the agent already checked exactly this change, its report is used instead of running the check again. When the check passes with a higher value than before, it commits the folder at once and pushes that commit into the project's open round with `git push --force devsim <commit>:refs/heads/miners/<name>/<project>`. If no round is open, as while the last one is evaluated, the push waits and goes out as soon as the next round opens.
6. A picked task is done when the check shows it complete, and the next task starts. With the agent's own choice, each push is followed by the next feature in the same way, on top of the pushed work. Each push adds to the value, because the check scores everything since the base.
7. If the check fails or the change adds no value, gives the agent the check's summary and runs it again, up to `max_fix_rounds` times for each task. A picked task that runs out of attempts or time is left, and the next one starts. The agent's own choice ends the project's work when its attempts run out or it adds nothing after a push. The project starts again in its next round, from where it left off.

When a round opens on a newer base, as after a merge, the work moves onto it before the next check or task. After your own push merged, only the work since that push moves; otherwise all of it does, merged three-way. Work that does not apply is kept in `git stash`, and the work starts afresh on the new base. The value starts again from zero there, because the check scores everything since the base.

Each push goes into the round open at the time; the last commit pushed in a round is your submission in that round. The miner remembers its best push on each project's base in `.agent-miner/pushed.json`, so while the base stays the same, later work, after a restart too, pushes again only with a higher value.

The time each project's last whole check took is kept in `<cache>/state.json` and goes into the agent's prompt. `agent-miner round` uses it too: it keeps each project's work within its next round, skips the round if it closes too soon for the agent and one check, stops the agent at the closing time less `push_margin_seconds` and that check time, and the last commit pushed before the round closes is the submission.

### Direct merges

Direct merges are for the owner's own miner: the work goes into staging at once, with no round and no check by the sim ([docs/devsim.md](../devsim.md#direct-merges)). They need two switches:

1. The owner allows your miner direct merges. On the sim's website, signed in with the owner token, open `/owner` (such as `https://<sim address>/owner`), find the miner in the Miners table and press Allow direct merges. On the sim's server, `openware-devsim miner direct <name> on` does the same.
2. You turn direct work on for a project: tick Direct merges in the project's settings on the miner's page, run `agent-miner direct on --project <project>` (without `--project`, every ticked project), or set `direct: true` under the project in `project_settings`. The page's change applies when the project next starts; the command's and the file's when the miner next starts.

A project set to direct work has no rounds for the miner:

- **Start.** The work starts at once on the staging head, without waiting for a round.
- **Every agent run is pushed.** After each run the miner commits `tools/<project>/` and pushes it to `refs/heads/direct/<name>/<project>`, whether or not the check then passes. The sim merges the push if it keeps to the tool directory and builds, and the tool is on staging a few minutes later.
- **The check still runs.** Its findings go back to the agent as in a round, up to `max_fix_rounds` times for each task, and each fix run is pushed too. The agent is told that its work is merged after every run and to leave the tool building.
- **The base stays.** Your own merges move staging, and the work stays on the base it started on, so no base is prepared again after each push. The work moves onto the staging head only when something else changed the project there, such as an owner update to its spec.
- **Then the next stretch.** When the project's tasks run out, the work ends. It starts again on the new staging head once your last push has merged, and once more after a push the sim refused, so the agent can repair it. With nothing pushed and nothing changed for the project on staging, the miner waits: there is nothing new to work on. The same holds after Stop project. To start it at once, untick the project on the miner's page and tick it again.

The miner's log and `agent-miner status` say what became of each push: merged, with the staging commit it became, or refused, with the reason. If the owner has not allowed your miner direct merges, the miner says so once and works the project in rounds.

Staging then holds whatever the agent left, so turn direct work off again before the project's rounds matter: a base that fails lint opens no round for anybody.

## Results

`agent-miner status` lists your pushes in open rounds, with when each project's round closes, and your submissions with their status, value, rank and error code. With direct merges it also lists your latest direct pushes: merged, with the staging commit each became, or refused, with the reason. A push becomes a submission when its project's round closes; the sim then checks and ranks it. The results page at the server's address shows each submission's gates, tests, score breakdown, logs and diff; sign in with your token.

A push the sim refuses means that the project's round has closed, or that the token is not a miner token.

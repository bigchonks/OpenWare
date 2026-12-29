# The default miner

The default miner has an AI write changes to the apps, checks them as the validators will and submits what passes. The [miner guide](miner.md#start-the-default-miner) sets it up. This page explains how it works and everything you can set. The same program works on the [development sim](devsim-miner.md), the owner's test copy of the subnet; where the two differ, this page says so.

## How it works

The miner works on one project at a time, or [several](#several-projects-at-once), and repeats these steps until you stop it:

1. **Get the newest code.** It fetches main from the public repository and builds it. Only what changed is built again.
2. **Pick a task.** The feature or bug you picked on [its page](#the-miners-page), or else the open one worth the most that waits on nothing.
3. **Have the AI write it.** The AI gets a prompt with the task, the rules for the code and the tests that decide. It works in the clone, and can run the check and look at the app itself.
4. **Check.** Changes outside the app's folder are undone, because only that folder is submitted. Then the miner runs the validators' checks.
5. **Submit, or fix.** A change that passes and is worth more than the last one is sealed and submitted at once. A change that fails goes back to the AI with the findings, up to three times (`max_fix_rounds`).
6. **Go on.** The next task builds on top of the submitted work, so each new submission holds everything so far and replaces the one before.

When someone else's change to the project merges, the miner moves your work onto the new code first. Work that no longer fits is kept in `git stash`, and the task starts afresh.

A round's limits come from the subnet: your first submission in a round picks its project, and a project takes a limited number of miners ([the limits](miner.md#check-then-submit)). The miner's page says when a project is full, paused or not yours this round. A submission that comes less than a minute before the round closes goes into the next round. When your round's best submission fails the owner's last check, what it found becomes the AI's next task.

## Commands

From `subnet/`, each as `uv run --package openware-agent-miner agent-miner <command>`. In Docker, `docker compose exec miner agent-miner <command>` from the root folder while the miner runs, and `docker compose run --rm miner agent-miner <command>` while it does not.

| Command | Does |
|---|---|
| `init` | Reads your settings, checks that the hotkey is registered, installs and builds. Run it again at any time; it keeps your other settings. `--agent`, `--model` and `--base-url` choose the AI, and `--skip-install` skips the installing |
| `run` | Mines until you stop it |
| `round` | Mines one round of each project, then stops |
| `status` | Shows your submissions, scores and weight share |
| `check` | Runs the [validators' checks](#check-your-work) on the working tree |
| `look` | [Opens the app](#look-at-your-work) and saves pictures of it |

`agent-miner --config <file> <command>` uses another settings file than `~/.openware-agent-miner/config.yaml`.

## Choose the agent

### CLI mode

The default. The miner writes the prompt to `.agent-miner/prompt.md` in the clone and runs your command in the clone's root folder. The prompt goes to the command's standard input, unless an argument contains `{prompt_file}`, which is replaced with the prompt file's path. The command is stopped at its deadline.

```yaml
agent:
  mode: cli
  cli:
    command: [claude, -p, --dangerously-skip-permissions, --output-format, stream-json, --verbose]
```

To choose Claude Code's model and effort level, set `model` and `effort` under `cli`, or use the miner's page. The miner then adds `--model` and `--effort` to the command, in place of any already there. A project or task can choose its own; see [Model, effort and limits](#model-effort-and-limits). Other commands get neither.

`--output-format stream-json --verbose` makes Claude Code report each step as it happens. The miner turns those reports into readable lines, such as `> Bash: pnpm test`, for its log and its page. A config saved with the earlier default command, without those two options, gets them when the miner loads it.

Another agent that takes the file's path instead:

```yaml
    command: [my-agent, --instructions, "{prompt_file}"]
```

The prompt tells the agent to run the check itself with `uv run --project "<clone>/subnet" --package openware-agent-miner agent-miner check` from the folder it works in, and to run single test files with `--files`. The check uses the miner's own code from your clone and checks the folder it is run from, which is a project's copy when the miner works on several projects at once. The check takes several minutes, longer than Claude Code's usual two-minute limit for a shell command, so the miner sets `BASH_DEFAULT_TIMEOUT_MS` to 30 minutes and `BASH_MAX_TIMEOUT_MS` to 60 minutes for the agent unless you set them yourself. `--dangerously-skip-permissions` lets Claude Code run any command without asking, so use a clone that holds nothing else.

### API mode

The miner runs its own tool loop against a model API. The agent gets these tools:

| Tool | Does |
|---|---|
| `read_file`, `list_files`, `search` | Read files inside the clone, list the files git tracks or would track, search with a regular expression |
| `write_file`, `edit_file` | Write or edit files, only under `tools/<project>/` |
| `run_command` | Run `pnpm`, `node`, or `git status`, `diff`, `log` or `show`, without a shell. pnpm cannot change the dependencies or its own set-up, and git reads only the repository's own files. |
| `run_checks` | Run the full check and get its summary |
| `run_tests` | Run only the given test files: validation tests against the headless session, or the tool's own browser tests against its build |
| `finish` | End the work with a short summary |

The file tools stay inside the clone. `run_command` is not a sandbox: `pnpm` and `node` run the repository's own code, such as its tests and build scripts, with your user's rights, as a CLI agent's commands do. Use a clone that holds nothing else, or run the miner in Docker.

```yaml
agent:
  mode: api
  time_budget_minutes: null      # caps the agent's time for a project's work; null has no limit
  api:
    provider: anthropic          # anthropic, or openai for any OpenAI-compatible endpoint
    model: claude-opus-5-5
    key_env: ANTHROPIC_API_KEY   # the name in .env that holds the key
    base_url: null               # openai: such as https://api.openai.com/v1 or http://localhost:11434/v1
    effort: high                 # Anthropic only
    fallbacks: true              # Anthropic only: the API retries a declined request on another model
    max_steps: 200               # model turns per agent run
    max_context_tokens: null     # start a new conversation above this many tokens; null leaves it to the model's limit
```

For an OpenAI-compatible endpoint: `init --agent openai --model <model> --base-url <url>`. The key comes from `OPENAI_API_KEY` in `.env` unless `key_env` names another variable; a local endpoint without a key works too.

- **Failed requests.** A request that fails in a way that can pass by itself, such as a dropped connection, a reply that breaks off, a rate limit or an overloaded server, is sent again after 5, 20, 60 and 120 seconds, or after the wait the server asks for, up to 5 minutes. After the last try, or when the next wait would pass the agent's deadline, the run ends and the check follows. A refused key or a request the server finds invalid ends the run at once.
- **Long conversations.** A conversation only grows. When it no longer fits the model, or holds more than `max_context_tokens`, the miner starts a new one from the task prompt and tells the agent that its work so far is in the working tree. The limit needs token counts from the endpoint: Anthropic gives them, and an OpenAI-compatible endpoint does when its replies carry `usage`. Set it for a local model with a small context, some of which shorten a long conversation silently instead of refusing it, and set it well above the size of the task prompt: a conversation that is over the limit at its first reply is left to grow. Each reply's token counts are in the agent log.
- **Prompt cache.** With Anthropic, the miner asks for the one-hour prompt cache when the project's last whole check took more than four minutes or none has been timed yet, because the five-minute cache would run out during every check and the whole conversation would be written to it again; with shorter checks it keeps the five-minute cache, whose writes cost less.

### Other settings

| Setting | Default | Meaning |
|---|---|---|
| `projects` | On the subnet, every project that has a share of the pay | The projects to work on in a round, such as `[pdf-toolkit, audio-editor]`. The miner's page changes this for you. |
| `parallel` | `1` | How many projects to work on at the same time; with more, the one whose next task earns the most goes first. See [Several projects at once](#several-projects-at-once). The miner's page changes this for you. |
| `serve_ports` | `[4173, 4174]` | Two free local ports the check serves the platform on. With `parallel` above 1, the second project uses the next two, and so on. |
| `jobs` | `3` | Check steps that run at the same time |
| `push_margin_seconds` | `120` | With `agent-miner round`, time kept free before the round closes, for the last submission |
| `max_fix_rounds` | `3` | How often the agent gets the check's findings back for one task |
| `cache` | `~/.openware-agent-miner/cache` | Dependencies, builds, logs and reports |
| `interface_host` | `127.0.0.1` | The address the miner's page listens on |
| `interface_port` | `8190` | The port of the miner's page; `0` turns the page off |
| `project_settings` | none | Each project's picked tasks, model, effort and limits. The miner's page writes them; see below. |

### Project and task settings

The miner's page saves what you choose for a project under `project_settings`. You can also write it yourself:

```yaml
project_settings:
  pdf-toolkit:
    tasks: [pdf.split, pdf.merge]   # features and bugs to work on, in this order
    after_tasks: stop               # or choose: then the agent picks open tasks itself
    model: opus
    effort: high
    time_limit_minutes: 30          # agent time for the project in one round
    max_fix_rounds: 2
    task_settings:
      pdf.merge: {model: sonnet, effort: max, time_limit_minutes: 15}
```

Every setting is optional. A task's own setting comes first, then its project's, then the miner's: `agent.cli.model` and `agent.cli.effort`, or the API's `model` and `effort`, `agent.time_budget_minutes` and `max_fix_rounds`. Effort is one of `low`, `medium`, `high`, `xhigh` and `max`.

## Check your work

```sh
uv run --package openware-agent-miner agent-miner check
```

This is the validators' check: the same gates, the same tests and the same score for features and bugs. It leaves out what needs the validators' sandbox: comparing with other miners' work, benchmarks, and the value of speedups and maintenance. `miner check` measures the last three as well. It checks the whole working tree against the round's base, which is the newest main with your project's current code, and prints the gates, the validation tests that newly pass and the score. `--json` prints the full report, `--base` and `--project` pick another base or project. Changes outside `tools/<project>/` fail the scope gate.

To look at a few tests quickly, `agent-miner check --files tests/validation/pdf-toolkit/merge.test.ts` runs only the given test files, validation tests or the tool's own browser tests, with each test's result and first error. It decides nothing; the full check does.

`agent-miner check --files tests/damaged/<project>.test.ts` runs the project's [damaged-file tests](../validation.md#damaged-file-tests), which give the tool broken files. The full check does not run them. The owner's winner check does, with the same files, and a file that newly stops the tool keeps a winner from merging.

The check compares with the base's own results. On the subnet it runs the base's validation tests here first and keeps the outcome; the sim's server sends them.

Checks take turns. While the miner runs its own check of the same project, the command waits for it to finish; it never stops the miner. The other way round, a check command that is still running when the next check of that project starts is stopped, so that one an agent left behind at its deadline does not hold the project up.

## Look at your work

A test cannot say that a label breaks in the middle of a word, that a toolbar runs past the edge of the window, or that the window stops answering after Play. Someone has to look. `agent-miner look` shows the agent, or you, the tool as it stands in the working tree:

```sh
uv run --package openware-agent-miner agent-miner look --project audio-editor-native --run transport.play
```

It builds the tool, opens it with a file a person would open, runs the session commands after `--run`, and saves pictures of the window, by default 1 and 4 seconds after the commands (`--after` sets the times). It prints where the pictures are, which commands did not run, whether anything moved between two pictures, and whether the app was still running at the end. It decides nothing. For a browser app it then does the same on a phone, saves one picture of that and lists what does not fit: a control off the side of the screen, a button too small for a finger, too little room for the document.

- **Files.** With no `--files`, an audio tool opens a three-minute stereo song. The miner makes these files itself the first time, in `<cache>/samples/`: `song-44100.wav`, `song-48000.wav` and `voice-22050-mono.wav`. They are the length and shape of what people really open, which is where a slow or stuck tool shows; the one-second fixtures the validation tests use never show it. `--files` takes a sample by name, a fixture of the project or any path.
- **Commands.** `--run transport.play` runs a command of the tool's session; arguments follow as JSON, as in `--run 'select.time={"start": 1, "end": 2}'`.
- **A browser tool** is opened in Chromium inside the shell. **A native tool** is started as its own window: on Windows as it is, on Linux in a virtual display, which needs `xvfb`, `openbox` and `imagemagick`.

In CLI mode the miner tells the agent to run it before every full check and to open the pictures, so the agent sees what its user would see and fixes it before it is submitted. An API agent cannot open pictures, so it is not told of the command.

## Several projects at once

On the subnet a miner submits to one project a round (`projects_per_miner` in [`product/rounds.yaml`](../../product/rounds.yaml)), so one project at a time is enough while that limit is 1.

With more ticked projects than `parallel` allows, the miner chooses again after each task. It goes on with the project whose next task earns the most: the task's worth times the project's emission share in `product/projects.yaml`. Equal projects take turns, one task each. A project with no share comes after every project that has one; when no ticked project has a share, they all count the same. The next task is the one you picked, or the open one worth the most that waits on nothing.

A project goes on from where it was when it gets its place back. It keeps its place while its work is not yet in its last submission.

Set `parallel` to 2 or more, or change Projects at once on the miner's page, to work on that many projects at the same time. Then:

- Each project works in its own copy of the clone, a git worktree in `<cache>/copies/<project>`. A copy shares the clone's history and settings, has no branch checked out, and is kept between rounds, so later rounds only install and build what changed. The first round in a copy installs and builds it from the start, which takes 8 to 10 minutes for a desktop project.
- Your clone is left as it is.
- Each project serves its browser tests on its own two ports: the first uses `serve_ports`, the second the next two, such as 4175 and 4176.
- Checks take turns, including the ones the agents run themselves, so no check is slowed down by another. With `agent-miner round`, the agent in the second slot stops one check earlier than the first, so both last checks finish before the round closes.
- A higher number takes effect at once if a project is still waiting. A lower one lets the running projects finish first.

Each copy takes disk space for its own packages and builds, and a desktop project's Rust build adds a few gigabytes. To free the space, delete a project's folder in `<cache>/copies/`. The miner makes it again when it needs it.

## The miner's page

The page and the log say **pushed** for work the miner has submitted.

While `run` or `round` runs, the miner serves a page on your computer and prints its address when it starts: http://localhost:8190 unless you change `interface_port`. It updates every two seconds while you can see it; a tab in the background asks the miner nothing and catches up when you come back to it. Text you have selected, to copy it, stays as it is until you press a control or click elsewhere, while the rest of the page goes on updating.

When the miner stops, the header says "The miner is not running" and the page shows what it last knew. Leave it open: it carries on by itself when the miner runs again, and keeps what you chose and had not saved yet. Only a miner updated to a newer page asks you to reload.

The header shows how many projects the miner works on at once, with buttons to change it, and a button to pause the whole miner. The list on the left has every project there is, with each ticked project's round and when it closes: tick a project to work on it, or untick it, and open it to see and control it. On Windows, desktop tools such as `audio-editor-native` cannot be ticked, because they are checked in a Linux session.

**Overview** shows what each project is doing, a table of each project's round, task, last check and push, the miner's messages, and your pushes and latest submissions as `agent-miner status` shows them, and on the subnet your scores and your share of the miners' weight. Below them are the defaults for every project: the model, effort, time per project in a round and fix attempts.

A project's page shows what it is doing now, its task, the model and effort in use, its last check and its push, with four tabs:

- **Agent output**: Claude Code's messages and each tool it uses, or the API agent's messages and tool calls. Other CLI agents show what they print.
- **Tasks**: pick what the agent works on. See [Pick tasks](#pick-tasks).
- **Settings**: the project's model, effort, time in a round and fix attempts.
- **History**: each task of the project's work since the round it started in, with its model and effort, how long it took, how it ended and the value pushed. Details shows the prompts the agent got, the task's last check and its changes since the base. The latest check shows the end of each step's log.

With the keyboard, the tabs are one stop for the Tab key: the arrow keys, Home and End move between them.

Every change is saved to the config file and reaches the running miner at once. It applies from the next task the miner starts; the running task carries on.

### Pick tasks

The Tasks tab lists every feature and bug in the project's spec at its round's base, with its priority, worth, how many of its criteria are met, and whether it is complete, open or waiting on features it depends on. The list is fetched again when the project's round, base or push changes, and what you picked and have not saved stays. Search by id or title, and show open tasks, complete ones or all, of any priority; each project keeps its own search and filters.

Tick tasks to pick them. Picked tasks are worked on in the order shown; the arrows move a task up or down. A picked task can have its own model, effort, time limit and fix attempts. Under "When the picked tasks are done", choose whether the project stops for the round or the agent goes on choosing tasks itself. Press Save.

A task that is already complete, or was already worked on in this round, is skipped. With nothing picked, the agent chooses, as before.

### Model, effort and limits

A task's own setting comes first, then its project's, then the defaults on the overview. Claude Code gets the model and effort as `--model` and `--effort`. The Claude API gets both; an OpenAI-compatible endpoint gets only the model. Another CLI command gets neither, and the page says so.

- **Time per project in a round** caps the agent's time for the project's work. Empty means no limit, or until the round closes with `agent-miner round`.
- **A task's time limit** caps that task. When it runs out, the work is checked, pushed if it adds value, and the next task starts.
- **Fix attempts** is how often the agent gets the check's findings back for one task.

### Control a running project

- **Wrap up** stops the agent now, checks what it has, and pushes it if it adds value. The next task starts. Wrap up and Cancel task are there for a picked task and for one the agent chose itself.
- **Cancel task** stops the agent now and throws away its changes since the last push. Work already pushed stays. The next task starts.
- **Stop project** ends the project for its round and throws away its unpushed changes. The push stands.
- **Pause project** lets the running task finish, then waits. **Pause the miner** does that for every project and starts no new one. Resume to go on; the round's clock keeps running.
- **Skip this round** leaves a project that has not started out of its round. Between a project's rounds, **Skip its next round** does that for the next one.

Claude Code stops at once. The API agent stops after its current reply or command. If the check is already running, the miner waits for it and does not push; a check still waiting for its turn is dropped at once.

The page answers only requests addressed to this computer (`localhost` or `127.0.0.1`), and every change needs a code that only the open page holds, so other websites cannot change your settings or stop your miner. In Docker, compose publishes the page on your computer only.

## Files

| Path | Holds |
|---|---|
| `.agent-miner/prompt.md`, `.agent-miner/round.json` in the clone or the project's copy | The last prompt, and the round, project, base and ports the check uses |
| `.agent-miner/pushed.json` in the clone | The best commit and value pushed in each project's current round |
| `<cache>/logs/agent-<project>.log`, `<cache>/logs/commands-<project>.log` | The agent's output as readable lines, in either mode; the output of commands the API agent ran |
| `<cache>/copies/<project>` | The project's copy of the clone, when `parallel` is above 1 |
| `<cache>/runs/<project>/<round>/<task>/` | What each task left behind, for the page's History: the prompts, its last check's report and its diff, under the round the work started in. Each project's last three runs of work are kept. |
| `<cache>/work/<project>/report.json` and `logs/` | The last check's report and step logs |
| `<cache>/bases/` | Built bases; the two newest are kept |
| `<cache>/pnpm-store`, `<cache>/turbo` | Shared dependency store and build cache |

## When something goes wrong

- **The miner's page could not start**: another program uses port 8190. The miner keeps mining without the page. Set `interface_port` to a free port in the config file.
- **Port 4173 is in use by another program**: a server left behind by an interrupted check is stopped by the next check on its own, so this is another program. Stop it, or set two other free ports in `serve_ports`. With `parallel` above 1, the ports above them must be free too.
- **The model and effort fields are greyed out**: the agent command is not Claude Code, so the miner cannot pass them. With an OpenAI-compatible endpoint only effort is greyed out.
- **A picked task was skipped**: it is complete on the base or by this round's push, or it was already worked on in this round, in which case History says how it ended.
- **"... is not a copy of the clone"**: a folder in `<cache>/copies/` holds something else. Delete it, and the miner makes the copy again.
- **pnpm reports an unexpected store location**: the clone was installed with another store. Delete the clone's `node_modules` and run `init` again.
- **The hotkey is not registered**: register it ([miner guide](miner.md#3-register)), then start the miner again. A hotkey that was registered before can lose its place to newer miners when it does not earn.
- **The subnet will not take a submission**: the round closes too soon, or the project is full this round. The log says which, and the work goes into a later round.
- **The chain has not revealed the last round's commitment yet**: this can happen right after a round closes. The miner tries again on its own.
- **A fetch or push fails on a dropped connection**: the miner tries twice more on its own. A push that still fails is kept and tried again while the round is open: after 15 seconds, then after twice as long each time, up to every two minutes. With `agent-miner round` the miner also tries once more after each check and, at the end of the project's work, until the round closes; its last line then says if the push never went out. A refusal from the server is not tried again in the same round.
- **The miner hit a fault**: `agent-miner run` reports it and looks at the rounds again a minute later. The projects at work carry on meanwhile, and none is started a second time.
- **Claude Code reached its usage limit, or failed for another reason**: the miner runs it again after 1, 5, 15 and then every 30 minutes, unless the wait would pass the agent's deadline. The work so far stays in the tree. The log says when it tries next, and Stop project or Cancel task on the page ends the wait.
- **Docker says a bind source path does not exist**: `.env` is missing from the clone's root folder, or the wallet files are not where it says. The hotkey is expected in `<wallets folder>/<wallet>/hotkeys/<hotkey>`, beside `<wallets folder>/<wallet>/coldkeypub.txt` ([miner guide](miner.md#4-settings)).

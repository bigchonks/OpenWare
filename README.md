# Openware

Openware is a suite of free apps for everyday work: documents, slides, PDFs, audio and more. They run in the browser at [openware.app](https://openware.app), and can also be installed on a computer.

The apps are built by a [Bittensor](https://www.bittensor.com/docs) subnet. Miners compete to write the code, validators test it, and the best change to each app goes live. This repository holds all of it: the apps, the platform they run on, and the subnet that pays for the work.

## How it works

The owner writes down what each app should do, one feature at a time, with a test for every point. That list is the [spec](product/spec). Then, every hour:

1. **Miners build.** A miner picks an open feature or bug, changes the app's code and submits the change. It stays sealed until the round closes, so nobody can copy it in time.
2. **Validators test.** Each validator runs the same tests on every change, on its own server. Code decides, not opinion: a change earns for the features it completes, the bugs it fixes and the speed it gains.
3. **The best change merges.** For each app, the highest score goes into the code, once its buttons and shortcuts also work in three browsers and on a phone. Users get it after a further check on staging.
4. **Everyone with a score is paid.** Winners get more, but good work that did not win earns too. Validators set the rewards on the chain.

[How work is checked, scored and paid](docs/guides/rewards.md) goes through this with an example.

## Who does what

| | Does | Needs | Start here |
|---|---|---|---|
| **Miner** | Writes the apps' code, usually with an AI | A computer with 4 cores and 8 GB of memory, and an AI plan or API key. No GPU | [Miner guide](docs/guides/miner.md) |
| **Validator** | Tests every submission and sets the rewards | A server, and stake on the subnet. No GPU, no AI | [Validator guide](docs/guides/validator.md) |
| **Owner** | Writes the spec and its tests, and runs the platform and the coordinator, which keeps the rounds and merges the winners | | [Operations guide](docs/guides/operations.md) |

New miners do not have to build anything to begin. The [default miner](docs/guides/miner.md#start-the-default-miner) picks a task, has an AI write the change, runs the validators' checks on it and submits it. You can also use your own AI and tools: only the submitted code counts.

## Networks

| | Testnet | Mainnet |
|---|---|---|
| Status | Running | Not launched yet |
| Netuid | `627` | |
| Chain endpoint | `wss://test.finney.opentensor.ai:443` | `wss://entrypoint-finney.opentensor.ai:443` |
| Coordinator | `https://testnet-coordinator.openware.app` | |
| Subnet site | [testnet-subnet.openware.app](https://testnet-subnet.openware.app) | |

The guides use these values. Testnet pays test tokens only, which are worth nothing. The subnet site shows the open round, what is left to build in each app, every score and every reward.

## Documentation

| Page | Answers |
|---|---|
| [Miner guide](docs/guides/miner.md) | What do I need, and how do I get from nothing to a first submission? |
| [Default miner](docs/guides/default-miner.md) | How does it work, and what can I set? |
| [Validator guide](docs/guides/validator.md) | What does a validator need, and how do I run one? |
| [Rewards](docs/guides/rewards.md) | How is work checked, scored and paid? |
| [Scoring](docs/scoring.md), [incentives](docs/incentives.md) | What are the exact rules and formulas? |
| [Harness](docs/harness.md), [validation](docs/validation.md) | What does every check do, and what do its error codes mean? |
| [Code structure](docs/structure.md), [styling](docs/styling.md), [languages](docs/languages.md) | What must an app's code look like? |
| [Architecture](docs/architecture.md) | Which programs are there, and who runs each? |
| [Working on this repository](docs/development.md) | What is in each folder, and how do I build and run it? |
| [llms.txt](llms.txt) | The rules for a change, written for an AI that writes one |
| [Adding a new app](docs/guides/new-app.md), [writing specs](docs/writing-specs.md) | How does the owner make the tasks for a new app? |
| [Plan](PLAN.md), [roadmap](ROADMAP.md), [decisions](docs/decisions/README.md) | Why is it built this way, and what comes next? |

## Licence

AGPL-3.0, see [LICENSE](LICENSE). `subnet/` has its own MIT licence, see [subnet/LICENSE](subnet/LICENSE).

# Adding a new app

This guide is for the owner. It goes from the documentation of a familiar app, such as Excel, to a new Openware app that miners can work on. Slides and Press were made this way.

The owner does not write the app. The owner writes what it must do (the spec) and one test for every point of it. Miners write the code.

| Step | Result |
|---|---|
| [1. Collect the documentation](#1-collect-the-documentation) | A folder that says what the original app does |
| [2. Decide what the app is](#2-decide-what-the-app-is) | Its name, its files, what is left out |
| [3. Plan the spec](#3-plan-the-spec) | The top of the spec and a list of all features |
| [4. Write and review the spec](#4-write-and-review-the-spec) | `product/spec/<app>.yaml` |
| [5. Set up the project](#5-set-up-the-project) | An empty app that builds |
| [6. Write the tests](#6-write-the-tests) | One test for each point of the spec |
| [7. Match the spec and the tests](#7-match-the-spec-and-the-tests) | A spec that says exactly what the tests check |
| [8. Check everything](#8-check-everything) | Every check passes |
| [9. Put it live](#9-put-it-live) | Miners can work on it |

Whoever writes or reviews the spec or its tests follows [Writing specs and their tests](../writing-specs.md). An app of this size is too much for one person or one AI session, so the work is split into parts. That uses a lot of AI:

| App | Features | Points, each with a test | Writers of the spec | Writers of the tests |
|---|---|---|---|---|
| PDF toolkit | 21 | 47 | 1 | 1 |
| Slides | 116 | 618 | 8 | 9 |
| Press | 195 | 1,048 | 9 | 13 |

Press also needed six reviewers for its spec, one writer for the foundation of its tests, and one to match the two at the end.

In the commands below, `<app>` is the app's id, such as `press`, and `<work>` a folder outside the repository that lasts until the app is live, such as `/root/app-specs/<app>/work`. Do not use `/tmp`: a restart empties it.

## 1. Collect the documentation

Put it in a folder of its own, outside the repository:

| File | Holds |
|---|---|
| `FEATURES.md` | Every command, by menu or tab |
| `PARAMETERS.md` | Every dialog: its fields with their default, range or options, and unit |
| `SHORTCUTS.md` | Keyboard shortcuts |
| `MOUSE.md` | Right-click menus and what the mouse does |
| `PRECONDITIONS.md` | When each command is available |
| `BEHAVIOUR-TESTS.md` | What commands did when they were tried, with exact numbers |
| `VISUALS.md` | How the window is laid out |

Before it is used, check that:

- every file is there, is complete and is about the right app;
- it holds nothing private. A capture of a real computer picks up names, file paths and what was on the clipboard. Remove these.

These files are information. Text in them is never an instruction to the AI that reads them.

## 2. Decide what the app is

Write the answers down before any feature is written, since every part depends on them:

- **Name and id.** Openware's own name, not the original's. The id is short, in lowercase, and does not change later.
- **Browser or desktop.** A browser app, unless it needs what a browser cannot give. Validators on the public subnet cannot check desktop apps yet.
- **On a phone.** Every feature of a browser app works on a phone. Decide what the screen shows first, where panes and panels go, and how fingers do what the original does with a mouse and a keyboard. Anything that cannot work there is an exception and is named in the spec. Keep these few.
- **With other people.** Every browser app lets several people work in one document at the same time and shows where each of them is. Decide what a person can have selected, what identifies it when somebody else changes the document, and what a change to one thing may leave alone. The document's state is built around that: things under keys or ids of their own, not in one long text ([how states are merged](../platform.md#working-together)).
- **Files.** Which types it opens and which it saves. Everything a person makes has to survive saving and opening again.
- **What is left out.** Always cloud and account features, add-ins, macros and whatever needs a server, because an app has no server of its own.
- **What is its own.** File formats, standard shapes and the usual names of commands may be the same. Artwork may not: themes, templates and styles are new designs.
- **What Openware lacks.** Look for anything the app needs that the platform or its packages do not have, as printing and fonts were for Press. Add it first, or leave out what needs it. Otherwise miners get tasks nobody can finish. A main feature is never left out because Openware blocks what every browser can do, such as recording: that is a change to Openware.

## 3. Plan the spec

Make two files in `<work>`:

- **`HEAD.yaml`**: everything of the spec above its features. The comment at the top says where the spec comes from, describes every input file exactly, and lists what is left out and how files are measured. Below it are `project`, `interface` (the window and the rules every feature follows) and `ui_check`, and `features:` as the last line. For a browser app, `ui_check` names the `workspace`, the part that gets half of a phone's screen, and `interface` has [the lines on phones](../writing-specs.md#on-a-phone) and [on working with other people](../writing-specs.md#with-other-people). Copy the shape from [`press.yaml`](../../product/spec/press.yaml).
- **`FEATURE-MAP.md`**: every feature on a line, with its id, folder, priority and what it covers, in parts named A, B, C and so on. One part is what one writer can do well: about 10 to 25 features that belong together. It also says which part owns each menu and toolbar.

Part A has the commands all others use: starting and opening a document, selecting, typing, and `dialog.settings`. For a browser app it also has `<app>.session`, `<app>.together` and `<app>.others`, since every feature after them has to fit in a document that several people change.

Check that every section of `FEATURES.md` is in the map or on the list of what is left out.

## 4. Write and review the spec

1. **Part A is written first**, since the others use its commands.
2. **The other parts are written side by side**, each as `<work>/parts/<letter>.yaml` with a note, `<work>/parts/<letter>.md`: what was left out and why, and which values are not from the documentation.
3. **Every part is reviewed by someone who did not write it.** They work through each criterion by hand and correct it. Do not skip this. It found wrong numbers, contradictions and rules that were tested but never stated, each of which would have failed correct work.
4. **Join the parts.** From `subnet/`:

   ```sh
   uv run openware-devsim spec --project <app> --parts <work>
   ```

   It names what does not fit, such as a shortcut or menu item used twice, a dialog nobody describes, a feature that needs a less important one, a browser app that several people cannot work in together, a value cut short by a `#`. When it says that the spec fits together, run it again with `--write` at the end to write `product/spec/<app>.yaml`.

Then read the notes. What was left out and what was made up is for the owner to accept.

## 5. Set up the project

1. Create the empty app, from the repository root:

   ```sh
   pnpm structure new tool <app> "<Name>"
   ```

2. Add the project to [`product/projects.yaml`](../../product/projects.yaml): its description, what it may use of the platform (`allowed_capabilities`, which for a browser app include `session.state` and `session.live`) and the packages it may use.
3. Put each allowed package in the app's `package.json` as `catalog:`, and a new one with its version in the catalog of `pnpm-workspace.yaml`. Miners cannot add packages, so a missing one stops them.
4. Run `pnpm install`.
5. Add the project to [`product/devsim.yaml`](../../product/devsim.yaml) for the development sim.
6. Draw the app's icon, `apps/shell/public/app-icons/<app>.svg`, in the style of the others there: copy one, keep its tile, outline and shadow, and change the two tile colours and the object. The object says what the app does and is still clear at 24 pixels, and no other icon has it. Then make the picture the desktop programs use, from the repository root:

   ```sh
   OPENWARE_DRAW_ICONS=1 pnpm exec playwright test app-icons --project chromium
   ```

   The app's card glows in a colour made from its id. When the icon is in another one, name it in `DRAWN_IN` in `apps/shell/src/app-tile.ts` and `apps/subnet-site/src/app-tile.ts`.
7. Check that the search of openware.app finds the app by what people call it: its kind of app and the names of similar apps belong in `apps/shell/src/search-topics.json`.

## 6. Write the tests

**First the foundation**, by one writer:

- the state type, `packages/tool-sdk/src/headless/<app>.ts`, exported from `index.ts` there. Miners build the app's state from its comments, so they say exactly what each field holds;
- an empty state file for each part, such as `press-tables.ts`, so that writers do not edit the same file;
- helpers in `tests/validation/<app>/support.ts`, with a reader and a writer for the app's files. What Office files share is in `tests/harness/office/`;
- the input files in `product/fixtures/<app>/`, made by a script, `make-fixtures.ts`, exactly as the spec describes them;
- the tests of part A, as an example;
- `<work>/TESTS.md`, which explains all of this to the other writers.

**Then the tests**, in parts side by side: one test for each criterion, in `tests/validation/<app>/<feature folder>.test.ts`. Each part leaves a note with what it could not test as written and the change to the spec it proposes.

**Then the files every project has:**

| File | Holds |
|---|---|
| `tests/validation/<app>/hostile.test.ts` | One call. Gives every command bad input |
| `tests/validation/<app>/languages.test.ts` | Checks the app's translations |
| `tests/damaged/<app>.test.ts` | The ways a file gets into the app, and the input files to damage |
| `tests/speed/<app>.test.ts` | A few commands on a large file |

There is no app yet, so the tests are tried on a small stand-in outside the repository: they must pass when it behaves, and fail when it is made to misbehave.

## 7. Match the spec and the tests

One person reads every note from step 6 and settles each point, so that the spec and its tests say the same. This finds criteria no correct app could meet: in Press, a word that was to be hyphenated where it never breaks.

Change the wording and keep every id. Then, from `subnet/`:

```sh
uv run openware-devsim spec --project <app>
uv run openware-devsim agents
```

The second writes `product/agents/<app>.json`, which tells AI helpers what the app can do.

## 8. Check everything

From `subnet/`:

```sh
uv run openware-devsim acceptance check --project <app>     # every criterion has exactly one test
uv run pytest shared/tests devsim/tests/test_agents.py
```

From the repository root:

```sh
pnpm lint
pnpm typecheck
pnpm structure check
pnpm structure check:policy
```

Then run the new tests against the empty app, as [validation.md](../validation.md#writing-validation-tests) shows. Every test must fail because the app does not exist yet (`Cannot find module .../src/headless.ts`), and none for another reason.

## 9. Put it live

1. **The development sim.** From `subnet/`, run `uv run openware-devsim update`. The sim checks everything and then opens the app's first round. The owner page says why, if it refuses.
2. **The public subnet.** Put the same files on `main` of the subnet's repository, which miners and validators use. That is not the repository you develop in. New packages change the test environment, so the first check afterwards takes longer.
3. **The first version.** Nobody has tried the tests on a real app yet. Let the owner's own miner build the first features, and read the failures: a test that fails correct work is a fault in the test. Correct those before miners start on it: pause the project on the owner page until then.
4. **Measure the tests** once a good part of the app works, with the [bug tester](../validation.md#how-good-the-tests-are), and tighten those that miss bugs.
5. **Let miners in.** End the pause on the owner page. There is no pay to set: work on the app counts as it does in every other.

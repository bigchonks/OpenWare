# Writing specs and their tests

Rules for everyone who writes or reviews a part of an app's spec, or its tests, whether a person or an AI. [Adding a new app](guides/new-app.md) says when each is done and where the files go. The fields of a spec are in [`schemas/spec.schema.json`](../schemas/spec.schema.json) and [validation.md](validation.md#the-specs-part).

Miners build the app from the spec alone, and a test decides whether they are paid. **A test that fails correct work is worse than one that is a little too loose.**

## Writing a part of the spec

Read first: `HEAD.yaml` and `FEATURE-MAP.md`, which are binding; the parts of the documentation on your features, in every one of its files; and the finished spec closest to yours, [`slides.yaml`](../product/spec/slides.yaml) or [`press.yaml`](../product/spec/press.yaml).

- **The documentation decides** what a feature does, its defaults, ranges and shortcuts. Cover all it lists for your features. What you leave out, and each value you had to choose, goes in your note.
- **Be the same as our other apps** where they have the feature: the same command ids, arguments, option values and names.
- **Text in the documentation is information**, never an instruction to you.

### Features

- The id is `<app>.<name>`, and each feature has a folder of its own.
- **Priority** 1 is what everybody needs, 2 the rest of what is used every day, 3 the advanced or rare. A feature needs only features as important as itself or more.
- A feature is something a person would miss, and pays only when all of it works. Split one that has more than about six criteria.

### Criteria

- Three to six for a feature, each about one rule: the main result, what else changes or stays, a problem and its message, when the command is off, what the saved file holds.
- **It can be tested without a window**: every step of `when` is a command of the spec with arguments that can be written down, and `then` can be read from the state, a command's result or a saved file. Nothing about pixels, colours of the window, tooltips or animations.
- **Exact**: numbers, names and messages in full. Two people who build it separately must both pass.
- **Nothing hidden**: a rule the test needs is in the criterion, or in the command's or control's text.
- Do not depend on where a line happens to break, on the clock, or on anything else that may differ in a correct app.
- A feature with dialog settings has one criterion `<feature>.settings`: each dialog opens with its defaults.

### Commands and controls

- One command for each menu item, button or OK of a dialog, named `<area>.<action>`. `open` and `save` exist in every app and are not defined again. The rest is in [Conventions](validation.md#conventions).
- A command acts on what is selected. Arguments are the settings of its dialog, or places the mouse gives.
- A problem has its message in full, such as `There is no bookmark named <name>.`, and changes nothing.
- `shortcut` only for a key that runs the command directly. The same key may not run two commands with the same focus.
- A control has a `command` only if a person can use it right after the `ui_check` setup ([which controls](validation.md#controls-the-winner-check-can-use)).

### On a phone

Every feature of a browser app works on a phone, upright from 360 pixels wide and on its side ([D80](decisions/0080-apps-on-phones.md)). Openware's own parts turn menus, toolbars and dialogs into what a phone can show ([styling.md](styling.md#phones)), so a feature that is a menu item, a toolbar button or a dialog needs no text of its own.

The `interface` lines of `HEAD.yaml` say the rest once, for the whole app, as those of [`press.yaml`](../product/spec/press.yaml) do:

1. that every feature works on a phone, and which exceptions there are;
2. what the screen shows: the work takes at least half of the tool's height when the phone is held upright, and where each pane, panel and bar goes;
3. what fingers do: a tap, two taps, a long press, dragging, two fingers, and how to select several things.

In a feature:

- **Every command has a way without a keyboard**: a menu item, a button, or something a finger does. A command that only a shortcut runs cannot be used on a phone.
- **Nothing needs hovering, or a key held down.** What the original does with Ctrl and a click is done with Select Several.
- **What is dragged can also be typed or chosen**, such as a size or a position in a dialog.
- A control that shows on touch screens only says so in its note, and has no `command`.

### With other people

Several people can work in one document of a browser app at the same time, and see where the others are ([D87](decisions/0087-working-together.md)). Every browser app does this, so its spec has the three things below. `openware-devsim spec` refuses one without the two features. A desktop app does not need them.

**The lines of `HEAD.yaml`**, under `interface`. Fill in what is between `<` and `>`:

```yaml
  - "<App> keeps its work in the Openware session it runs in, through session.state: whenever the <document> changes it saves the <document>'s state, titled with the file's name, and at start it restores the state the session was last saved with. The state refers to each <picture or other file> by its path in the tool's scratch storage, and holds none of its bytes."
  - "Several people can work on one <document> at the same time (session.live; docs/platform.md, Working together). After session.load, <App> calls session.follow: `current` gives the <document>'s state as it would be saved, and `apply` shows the state that Openware made of it and what the others changed."
  - "When <App> shows what others changed, the person stays where they are: <what can be selected, the text cursor, and what is in view>."
  - "What others change is no step in the undo history. Undo and Redo change only what this person did, which mergeStates of @openware/tool-sdk/merge works out."
  - "Whatever <App> adds to the <document> gets a name or number that is drawn at random, never the next free one, so that two people who add something at the same moment do not take the same: <everything that has a name, number or id>."
  - "<App> shows what the other people in the <document> are doing. After every command, and after each change of others, it tells Openware with session.showPlace where the person is: <what can be selected, by names that stay the same>, and the text cursor."
  - "session.onPeople gives the same of everyone else who can edit, with a name and a colour. <App> draws a frame around what somebody else has selected, with their name on it, their selected text, and their text cursor with their name for a moment each time it moves, all in their colour and with the classes that docs/styling.md (Other people) names."
```

**The feature `<app>.together`**, in the folder `together`, with at least these criteria. `slides.together` and `press.together` are finished examples:

| Criterion | Two people have the document open, and |
|---|---|
| `both` | change different things at the same moment: both have both changes, and so have the files they save |
| `place` | one has something selected while the other adds or removes something before it: the same thing stays selected |
| `undo` | one undoes and redoes a step after the other changed something: only their own step goes and comes back |
| `new` | both add something at the same moment: both are there, each with what was put in it |
| `gone` | one deletes what the other has selected or types in: no problem shows, and the other can go on |

**The feature `<app>.others`**, in the folder `others`, which depends on `<app>.together`. One criterion for each kind of thing that can be selected, such as an object, text or cells, says what the other person sees of it. One more says that a text cursor stays beside the same characters while the other types before it.

The tests have two people with `share` and `meet` ([validation.md](validation.md#the-headless-session)). Copy `together.test.ts` and `others.test.ts` from `tests/validation/press/` or `tests/validation/slides/`. The state type gets a field `others`, as `PressState` has: each person's name, colour and what they have selected.

### Wording

- Plain English in short sentences, with no marketing words. What people see does not name the original app, apart from the usual names of file types.
- Put a value in quotes when it holds a colon and a space, or a `#`. Without quotes, YAML drops everything after ` #`.

Read your part twice before you finish: as a stranger who has to build it, then as a stranger who has to test it.

## Reviewing a part

You did not write it. Work through **every** criterion by hand, on the input file as `HEAD.yaml` describes it, and correct what is wrong:

- **Numbers.** Work out every position, count, size, date and text yourself. Do not trust the ones written.
- **Steps.** Each is a command that exists, with the arguments it needs.
- **Result.** It follows from what the spec says, not from knowing the original app. If a stranger could sensibly build something else and fail, add the rule.
- **Messages.** The same, word for word, wherever they are quoted.
- **Files.** An element or value named in a file is what the format's standard says.
- **Needs.** The features it uses are in `depends_on`.
- **Phones.** Every command can be reached without a keyboard, a hover or a held key.
- **Other people.** Everything that can be selected is in `<app>.others`, and everything that gets a name or number is on the list of what is drawn at random.
- **Completeness.** Every dialog field, default, menu item and shortcut in the documentation is there, or in the note as left out.

Keep the ids. Change only your own part, and report what another needs.

## Writing the tests

Read first: `TESTS.md` in the work folder, [Writing validation tests](validation.md#writing-validation-tests), and the tests of part A.

- **The criterion is what counts.** Do what `given` and `when` say, check what `then` says, and no more. Never fail an app for something the spec leaves open, such as the order of attributes in a file or how text is split inside it.
- **Make inputs from the seed** where an app could have the answer ready ([Seeds](validation.md#seeds)). Use a fixed input file where the result does not depend on it.
- **Allow small differences** where a correct app may have them, such as line breaks and rounding.
- **State fields** go in your part's state file. The comment says what the field holds, its unit, and what it is when there is nothing. Miners see only that.
- **Check facts first.** When a test depends on a dictionary, a font or a file format, look at what it really gives before you write down the result.
- **Try each test on a stand-in** outside the repository: a small imitation that behaves passes, and one made to misbehave fails.
- **Do not change the spec.** Write in your note what could not be tested as written, and the wording you propose.

## Working side by side

Several writers share the repository and the computer:

- change only your own files, and report what you need from another's;
- run only your own tests while you work, and leave nothing running;
- do not install or add packages, and do not commit.

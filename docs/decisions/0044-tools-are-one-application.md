# D44: A tool is one application

Status: accepted. [D45](0045-claims-change-any-tool-code.md) replaces the scope rule below.

## Context

The PDF toolkit's spec described every feature as its own panel with its own file picker, the styling guide placed one panel per feature on the page, and the code rules left no place for state that several features share: features could not import each other, and shared code could not hold reactive state. Miners built exactly that, a page of separate tools in boxes, and the acceptance tests required it, down to a pair of Move up and Move down buttons on every page. The deterministic checks measure whether features work, not whether the software hangs together, so the spec and the rules are the only levers on that.

## Decision

- **The spec describes the application.** A spec can have an `interface` section: how the tool fits together, its layout and the rules every feature follows. The miner's prompt shows it above the features. The PDF toolkit's spec is rewritten around one document workspace: open a PDF once, see its pages as a grid, select them as in a desktop application, act on them from one toolbar and its menus, and save once. Its acceptance tests drive that interface, including selection with Shift and Control, dragging pages, keyboard shortcuts and dialogs.
- **The code rules have places for the whole application.** `src/app/` holds the frame: the layout, toolbars and menus that place what features provide. `src/model/` holds state several features share, such as the open document and the selection, and the operations on it. `src/shared/ui/` holds components two or more features use. Features still never import each other, and the model never imports a feature.
- **The styling guide describes the frame**: a toolbar, the workspace and a side panel, with patterns for menus, selection, side panel sections and dialogs. The example tool follows it, and new tools start without a panel layout.
- **The real subnet's scope rule** lets a feature claim change `src/app/` and `src/model/`, like `src/shared/`.
- The development sim can put a tool back to the owner's copy with an owner update (`update --reset`), for a spec that starts a tool over.

## Consequences

Features build into one application instead of standing apart, and a test can hold the interface to the standard of desktop software. A higher-ranked feature, such as the workspace itself, often has to exist before the others can be tested, so the first submissions build the frame and the model. Submissions in one round touch the same frame and model files more often, so they conflict more; carried-over submissions that conflict fail the rebase and are resubmitted on the new base. The PDF toolkit merged on the sim before the rewrite no longer matches the spec and is reset. The harness's own test corpus keeps a frozen copy of the earlier PDF spec, so its gate tests do not depend on the product spec.

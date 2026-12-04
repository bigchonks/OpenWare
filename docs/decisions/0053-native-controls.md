# D53: One set of controls for native tools

Status: accepted. For native tools what [D48](0048-openware-stylesheet.md) is for browser tools.

## Context

A native tool shared only the theme's tokens and the icons. Everything else it built itself from egui's widgets: its menus, toolbars, dialogs, number fields, dropdowns and tooltips, with their look, their accessible roles and names, and their keys. The same control was therefore built, and got wrong, again in each part of each tool: menu items with the wrong role, a dropdown of the tool's own, buttons in boxes too narrow for their names, icons painted by hand, a toolbar that ran past the edge of the window. Each of these looked different from the next, and each could fail the owner's interface check on its own.

## Decision

- **The controls are owner code.** `openware_native::ui`, in the `openware-native` crate ([`packages/native-sdk`](../../packages/native-sdk/README.md#controls)), holds the theme and every ordinary control: buttons, icon buttons, toolbars, menus and their items, dialogs, forms, number fields, sliders, text fields, dropdowns, checkboxes, radio buttons, tabs, groups, status text, notices, the empty state, progress and tables.
- **One call sets the look.** `ui::install` applies the tokens of `packages/tool-sdk/styles/theme.json` to egui in both themes, and registers the icons. A tool sets no colour, size or font of egui's itself.
- **A control comes with its role, name and keys.** Each takes the name the spec gives it and exposes the role the spec lists, so a tool cannot give a control the wrong one.
- **Proven with the check's own code.** The crate's gallery example shows every control. `tests/harness/native-controls.spec.ts` opens it and uses each control with the code the owner's interface check uses on a tool (`tests/harness/interface-native-support.ts`), so a tool built from the controls passes that check for them.
- **Tools build from them.** A native tool builds its interface from these controls and paints only what it alone has, such as a waveform, in the tokens' colours. A part of a tool that still has a control of its own is moved over when it is next worked on.
- **Controls are added, not changed under a tool.** A control's function keeps its name and its meaning. The look may change, and every tool takes the change when it is next built.

## Consequences

The crate now depends on egui, at the version eframe brings to a tool, and its lockfile carries eframe for the gallery. A change to a control is a change to every native tool, so it is made with the gallery's test run.

On Windows the text is set in Segoe UI, the system's interface font, which Openware's `font-sans` token names; elsewhere in egui's own font.

Not covered: the same set for browser tools, which still share a stylesheet and build their own controls ([D48](0048-openware-stylesheet.md)), and native tools running in a browser.

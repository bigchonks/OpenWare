# D80: Every browser app works on a phone

Status: accepted. Builds on [D48](0048-openware-stylesheet.md).

## Context

The website adapts to a phone, the apps in it do not. Their specs ask for a window at least 1,024 pixels wide, and nothing opens an app at another size. At 390 pixels, Press keeps a third of the height for the page, Slides and the audio editor run off the side, and every button is 32 pixels high.

Validators run an app's code without its window, so a layout can earn a miner nothing. Only the winner check sees the interface.

## Options considered

- **Everyday features only.** Less to build, and people find things missing on their phone. Every feature needs a decision, and the check a list.
- **Everything, apart from exceptions a spec names.** One rule, simple to check. It needs a layout that turns any menu, toolbar or dialog into one a phone can show, without work for each feature.

## Decision

- **Every feature of a browser app works on a phone.** A spec names its exceptions, such as keyboard shortcuts. Desktop apps are left out.
- **The layout is Openware's.** The stylesheet puts the menus behind one Menu button, keeps toolbars to one row that is swiped, and makes menus, dialogs and closable panels sheets. The SDK turns a long press into a right-click and keeps hover events from a finger, which would move a menu under it. [styling.md](../styling.md#phones) has the parts.
- **It wins over a tool's own rules where menus and dialogs lie.** Everywhere else a tool's rule still wins. A tool places a menu for a wide window, and on a phone that place is off the screen.
- **The winner check has a phone run.** It uses every control with a finger and measures whether the tool and its dialogs fit and the work has its room ([validation.md](../validation.md#on-a-phone)). Only new failures count, as in every other run.
- **The apps from before are changed through a bug.** Press, Slides, the audio editor and the PDF toolkit each list `bug-phone`, whose test reads the source for the phone parts. The dev server miner fixes them with direct merges, and the phone run says whether the result fits.
- **The menu bar is a `popover`.** The browser opens and closes it, so tools need no code for it. Browsers from before 2024 show the menus as a list instead.

## Consequences

- Apps that draw their menu bar and toolbars with classes of their own get the sheets and the larger buttons at once, and one row of tools only when they move to Openware's parts.
- Larger buttons in rows that still wrap take more room than before, so the stylesheet goes live together with the changed apps.

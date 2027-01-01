# D92: A winner is checked for what it changed, and everything once a day

Status: accepted. Changes the winner check of [D50](0050-validation-runs-code.md) on the public subnet.

## Context

The winner check used every control and shortcut of a tool in three browsers and on a phone, on the winner and on main. For Press and Slides that took about 80 minutes for one winner. With 12 apps and rounds of an hour, the owner's server would have needed about four times the processor cores.

## Options considered

- **A larger server.** Costs every month, and more with each app.
- **Only the features a change touches.** Fast, but most changes also touch code the whole tool shares, and nothing would look at the rest.
- **The whole check whenever shared code changes.** Of the last 80 changes to Press and Slides, 72 would still have had most of it.
- **By what the change touches, with the whole check once a day.**

## Decision

- The features a winner's change touches or newly completes are checked in every browser and on the phone.
- When it touches shared code, every other control is used once, in Chromium.
- Main runs only the tests that have a problem on the winner, and tests main is known to fail are left out for winners.
- Before each scheduled promotion, each tool that changed has the whole check on the build that is to go to production. What newly fails there holds the tool back.

## Consequences

- A fault that only shows in Firefox, WebKit or on a phone, in a feature the winner did not touch, can be on staging for up to a day. It does not reach production, unless the owner promotes by hand.
- The daily check does not say which merge caused a fault, and costs no miner a penalty.
- A control that main fails and a winner repairs is only watched again after the next whole check.
- What goes to production is up to 12 hours older than staging.

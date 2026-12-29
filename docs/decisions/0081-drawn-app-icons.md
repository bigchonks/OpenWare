# D81: Drawn app icons

Status: accepted. Replaces the two-letter tiles of [D40](0040-landing-catalog-and-app-tiles.md).

## Context

Each app was shown as two letters on a coloured tile made from its name. The tiles say little about an app and look like Adobe's icons.

## Options considered

Four cartoon styles were drawn for three apps: stickers with a white edge, characters with a face, objects filled with the night sky of Openware's logo, and comic tiles.

## Decision

- **Comic tiles.** A square tile with a thick dark outline, rays and a hard shadow, and one object on it that says what the app does.
- **The owner draws them.** Miners supply none, so all icons look like one product. A project has one drawing, `apps/shell/public/app-icons/<project>.svg`, which the website and the subnet site show.
- **The desktop programs use a picture of it.** `<project>.png`, beside the drawing, is in the bundle each program already carries. A test compares the two.
- **An app without a drawing shows its letters**, on a tile in the same style.

## Consequences

- A new project needs an icon, and `tests/platform/app-icons.spec.ts` fails without one ([new-app.md](../guides/new-app.md#5-set-up-the-project)).
- An icon reaches openware.app with the site, not with the app's release.
- The desktop window no longer draws text, so it does without the interface toolkit's fonts.

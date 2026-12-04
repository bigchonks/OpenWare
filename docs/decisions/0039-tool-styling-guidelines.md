# D39: Tool styling guidelines enforced by checks

Status: accepted. [D48](0048-openware-stylesheet.md) adds an Openware stylesheet that every browser tool inherits and can override, replacing the choice below not to ship one.

## Context

Miners write every tool, each in their own way. Without shared rules, tools drift apart in colour, type and spacing, and some break in one of the two themes. The shell and the tools should look like one product. The owner could hand miners a base stylesheet or a component library, or give them tokens and rules and check that they follow them.

## Decision

Consistency comes from two things. The SDK's theme tokens (`packages/tool-sdk/src/theme.ts`) are the only source of colours, fonts, sizes and spaces, for the shell and for every tool. The miner-facing rules in [docs/styling.md](../styling.md) say how to use them, and `openware check` enforces the hard rules like the structure rules, from the `style:` section of `structure.yaml`: no colour literals, fonts and font sizes only from tokens, no unknown tokens, no `!important`, and every tool declares `ui.theme`. Layout patterns, spacing, both themes and accessible controls are documented as recommendations but not checked.

The owner does not ship a base stylesheet or a component library for tools. Either would be too limiting for the range of tools miners build, and would tie every tool to owner code that the owner then has to keep stable.

## Consequences

Style findings carry rule ids (`style-color-literal`, `style-font`, `style-unknown-token`, `style-important`, `style-theme`) and fail the structure gate like other findings. Existing code that breaks a rule can be accepted in `structure-baseline.yaml`, and clearing those entries earns maintenance value. `tools/example` is the reference implementation and passes every rule, and `pnpm structure new tool` writes a stylesheet that follows the guidelines. New tokens can be used as soon as the SDK adds them; token names are never renamed or removed. The look of each tool's layout stays the miner's choice within the tokens.

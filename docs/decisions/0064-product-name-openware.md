# D64: The product is named Openware

Status: accepted.

## Context

The product had the working name Openware. The owner chose the name Openware and registered `openware.app` for it.

## Decision

The product's name is Openware, and its website is on `openware.app`.

- **Shown names.** Everything a person reads says Openware: the website, the desktop app ("the Openware app"), the desktop windows, sign-in pages, emails, passkey prompts, the paid plan ("Openware plan"), the subnet site ("Openware subnet"), the translations and the documentation.
- **Names in code.** Identifiers say `openware` too: package names such as `@openware/tool-sdk` and `openware-native`, the `Openware` type of the tool SDK, `openware.css` and the `--openware-` tokens, the `OPENWARE_` settings, program and image names such as `openware-harness`, the app id `openware`, the plan value `openware`, the desktop windows' address schemes and the markers at the start of a sealed submission (`OPENWAREB1`) and at the end of a desktop window's bundle (`OPENWARE`).
- **Ordinary words stay.** "A suite of tools" and "test suite" are English, not the name.

## Consequences

- Every settings file names its values `OPENWARE_...`. A file written for the earlier name is read as empty.
- A tool's code imports `@openware/tool-sdk` or depends on `openware-native`, so work based on a tree from before the change has to be moved onto the new names.
- A submission sealed with the earlier marker cannot be opened by the new code. Finished rounds are not read again, so the ledger is unaffected: no signed record contains the name.
- The desktop app keeps its files in folders named `openware` and its Start menu folder is `Openware`. A copy installed under the earlier name leaves its old folders behind and does not update to the new one.

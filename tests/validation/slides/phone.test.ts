import { join } from "node:path";
import { test } from "vitest";
import { expectPhoneParts } from "../../harness/phones.ts";
import { ROOT } from "../../harness/validation.ts";

// The bug's test reads the source of the interface, as a session has none to ask. The winner check
// uses the tool on a phone (docs/validation.md#on-a-phone).

test("slides.workspace.bug-phone", () => {
	expectPhoneParts(join(ROOT, "tools/slides"), ["menus", "toolbar", "panel", "several"]);
});

import { join } from "node:path";
import { test } from "vitest";
import { expectEveryLanguage } from "../../harness/languages.ts";
import { ROOT } from "../../harness/validation.ts";

// The bug's test reads the tool's files, as a session has no interface to ask (docs/languages.md):
// its catalogs, one for each of the suite's languages, and the source of its interface.

test("audio.workspace.bug-one-language", () => {
	expectEveryLanguage(join(ROOT, "tools/audio-editor-native"));
});

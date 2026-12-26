import { test } from "vitest";
import { withPart } from "../../harness/damage.ts";
import { damagedLimit, takesDamagedFiles } from "../../harness/damaged.ts";

// Damaged files that lose the user's work (tests/harness/damaged.ts).

const VIEW = "ppt/viewProps.xml";

test(
	"slides.workspace.bug-refused-file-replaces-deck",
	{ timeout: damagedLimit(2) },
	takesDamagedFiles({ command: "open" }, "chart.pptx", (deck) => [
		{ how: `with ${VIEW} empty`, bytes: withPart(deck, VIEW, () => new Uint8Array()) },
		{ how: `with ${VIEW} cut short`, bytes: withPart(deck, VIEW, (part) => part.slice(0, 200)) },
	]),
);

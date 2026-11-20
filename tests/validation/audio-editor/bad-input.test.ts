import { test } from "vitest";
import { badInputLimit, commandsTakeBadInput } from "../../harness/hostile.ts";

// The commands that stop answering when a number they are given is far too large. Each has to answer
// every case of its bad-input test (tests/harness/hostile.ts) promptly.
const COMMANDS = [
	"tracks.resample",
	"effect.high-pass",
	"effect.low-pass",
	"effect.classic-filters",
	"effect.delay",
];

test(
	"audio.pass-filters.bug-huge-numbers",
	{ timeout: badInputLimit(COMMANDS) },
	commandsTakeBadInput(COMMANDS),
);

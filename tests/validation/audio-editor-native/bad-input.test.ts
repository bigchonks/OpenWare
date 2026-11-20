import { test } from "vitest";
import { badInputLimit, commandsTakeBadInput } from "../../harness/hostile.ts";

// The commands that end the tool or stop answering when a number they are given is far too large. Each has to answer
// every case of its bad-input test (tests/harness/hostile.ts) promptly.
const COMMANDS = [
	"generate.tone",
	"generate.noise",
	"generate.silence",
	"generate.chirp",
	"generate.dtmf-tones",
	"generate.pluck",
	"generate.rhythm-track",
	"effect.change-speed",
	"tools.regular-interval-labels",
];

test(
	"audio.tone.bug-huge-numbers",
	{ timeout: badInputLimit(COMMANDS) },
	commandsTakeBadInput(COMMANDS),
);

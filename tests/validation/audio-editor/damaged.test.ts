import { test } from "vitest";
import { damagedLimit, takesDamagedFiles } from "../../harness/damaged.ts";

// Damaged files that lose the user's work or stop the editor (tests/harness/damaged.ts).

test(
	"audio.project.bug-refused-file-closes-project",
	{ timeout: damagedLimit(2) },
	takesDamagedFiles({ command: "open" }, "tone.wav", (wav) => [
		{ how: "with nothing in it", bytes: wav.slice(0, 0) },
		{ how: "cut to 20 bytes", bytes: wav.slice(0, 20) },
	]),
);

test(
	"audio.import-formats.bug-cut-flac",
	{ timeout: damagedLimit(2) },
	takesDamagedFiles({ command: "file.import-audio" }, "tone.flac", (flac) => [
		{ how: "cut to 20 bytes", bytes: flac.slice(0, 20) },
		{ how: "cut to 6 bytes", bytes: flac.slice(0, 6) },
	]),
);

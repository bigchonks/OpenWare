import { test } from "vitest";
import { withChecksums } from "../../harness/damage.ts";
import { damagedLimit, takesDamagedFiles } from "../../harness/damaged.ts";

// Damaged files that end the editor (tests/harness/damaged.ts).

/** `bytes` with `value` written at `at` as four bytes, the lowest first, and the checksums right. */
function withNumber(bytes: Uint8Array, at: number, value: number): Uint8Array {
	const changed = bytes.slice();
	new DataView(changed.buffer).setUint32(at, value, true);
	return withChecksums(changed);
}

// Where tone.ogg keeps the numbers the bug names.
const RATE = 40;
const COMMENT_LENGTH = 107;

test(
	"audio.import-formats.bug-damaged-ogg",
	{ timeout: damagedLimit(3) },
	takesDamagedFiles({ command: "open" }, "tone.ogg", (ogg) => [
		{ how: "with a comment length of 1", bytes: withNumber(ogg, COMMENT_LENGTH, 1) },
		{
			how: "with a comment length of 4294967295",
			bytes: withNumber(ogg, COMMENT_LENGTH, 2 ** 32 - 1),
		},
		{ how: "with a sample rate of 2147483648", bytes: withNumber(ogg, RATE, 2 ** 31) },
	]),
);

test(
	"audio.note-tracks.bug-damaged-midi",
	{ timeout: damagedLimit(1) },
	takesDamagedFiles({ command: "file.import-midi" }, "melody.mid", (midi) => {
		const changed = midi.slice();
		// The last field of the file's header, after its format and its number of tracks.
		new DataView(changed.buffer).setUint16(12, 0x8000);
		return [{ how: "with a division of 0x8000", bytes: changed }];
	}),
);

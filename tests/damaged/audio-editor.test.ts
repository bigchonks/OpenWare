import { damagedFileTests } from "../harness/damaged.ts";

damagedFileTests([
	{
		command: "open",
		files: ["tone.wav", "tone.aiff", "tone.flac", "tone.mp3", "tone.ogg", "tone.opus"],
	},
	{ command: "file.import-labels", files: ["labels.txt"] },
	{ command: "file.import-midi", files: ["melody.mid"] },
	{ command: "file.import-raw", files: ["tone.raw"] },
	{ command: "tools.sample-data-import", files: ["samples.txt"] },
]);

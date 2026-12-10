import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack } from "../../model/project.ts";

const names = (bytes: Uint8Array) => Object.keys(unzipSync(bytes)).sort();

describe("Multiple files", () => {
	it("export a WAV file per track heard, in a ZIP named after the project", async () => {
		const tool = createSession();
		addTrack("drums", 100, [new Float32Array(100)]);
		addTrack("bass", 100, [new Float32Array(100)]);
		await tool.run("track.mute", { track: 0, on: true });
		const file = await tool.save({ split: "tracks", naming: "number-before" });
		expect(file.name).toBe("drums.zip");
		expect(names(file.bytes)).toEqual(["01-bass.wav"]);
	});
});

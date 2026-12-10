import { describe, expect, it } from "vitest";
import { trackName } from "./track-name.ts";

describe("trackName", () => {
	it("drops the extension", () => {
		expect(trackName("tone.wav")).toBe("tone");
		expect(trackName("my.song.flac")).toBe("my.song");
	});

	it("keeps a name without one", () => {
		expect(trackName("noise")).toBe("noise");
	});
});

import { describe, expect, it } from "vitest";
import { nextTrackName } from "./next-track-name.ts";

describe("nextTrackName", () => {
	it("numbers from 1 and skips the numbers in use", () => {
		expect(nextTrackName("Audio", ["tone"])).toBe("Audio 1");
		expect(nextTrackName("Audio", ["Audio 1", "Audio 3"])).toBe("Audio 2");
	});
});

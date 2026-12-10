import { describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { addLabelTrack } from "../../model/project.ts";
import { currentRows } from "./state.ts";

describe("Label Editor", () => {
	it("opens with every label in time order, by its track's index", () => {
		createSession();
		addLabelTrack("A", [{ text: "late", start: 2, end: 2 }]);
		addLabelTrack("B", [{ text: "early", start: 1, end: 1.5 }]);
		expect(currentRows().map(({ track, text }) => [track, text])).toEqual([
			[1, "early"],
			[0, "late"],
		]);
	});
});

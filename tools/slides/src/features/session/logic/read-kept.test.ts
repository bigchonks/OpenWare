// @vitest-environment node
import { expect, test } from "vitest";
import { readKept } from "./read-kept.ts";

const KEPT = {
	name: "deck.pptx",
	hasFile: true,
	hasUnsavedChanges: false,
	parts: {
		"ppt/presentation.xml": "<p:presentation/>",
		"ppt/media/image1.png": { name: "photo.png", scratch: "presentation-files/1.png" },
	},
};

test("Reads a presentation that a session kept", () => {
	expect(readKept(KEPT)).toEqual(KEPT);
});

test.each([
	null,
	"deck.pptx",
	[KEPT],
	{},
	{ ...KEPT, name: 1 },
	{ ...KEPT, hasFile: "yes" },
	{ ...KEPT, hasUnsavedChanges: null },
	{ ...KEPT, parts: [] },
	{ ...KEPT, parts: { "ppt/presentation.xml": 1 } },
	{ ...KEPT, parts: { "ppt/media/image1.png": { name: "photo.png" } } },
])("Takes nothing else for one: %j", (state) => {
	expect(readKept(state)).toBeUndefined();
});

// @vitest-environment node
import { expect, test } from "vitest";
import { readKept } from "./read-kept.ts";

/** Where Slides keeps a picture, by what it holds. */
const PICTURE = `presentation-files/${"0a".repeat(32)}.png`;

const KEPT = {
	name: "deck.pptx",
	hasFile: true,
	fileSize: 31_000,
	hasUnsavedChanges: false,
	parts: {
		"ppt/presentation.xml": "<p:presentation/>",
		"ppt/media/image1.png": { name: "photo.png", scratch: PICTURE },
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

test.each([
	"options.json",
	"presentation-files/1.png",
	`x/${PICTURE}`,
	`${PICTURE}/../options.json`,
	PICTURE.replace("0a", "0A"),
])("Takes no presentation that names a file which is not a presentation's: %s", (scratch) => {
	const parts = { ...KEPT.parts, "ppt/media/image2.png": { name: "a.png", scratch } };
	expect(readKept({ ...KEPT, parts })).toBeUndefined();
});

import { expect, test } from "vitest";
import { readSession } from "./read-session.ts";

/** Where Press keeps a picture, by what it holds. */
const PICTURE = `document-files/${"0a".repeat(32)}.png`;

const KEPT = {
	name: "report.docx",
	format: "docx",
	hasUnsavedChanges: true,
	size: 1024,
	parts: {
		"word/document.xml": "<w:document/>",
		"word/media/image1.png": { name: "photo.png", scratch: PICTURE },
	},
};

test("Reads a document that a session kept", () => {
	expect(readSession(KEPT)).toEqual(KEPT);
	const text = { ...KEPT, name: "notes.md", format: "md" };
	expect(readSession(text)).toEqual(text);
});

test("A document kept without its size has none", () => {
	const { size: _, ...before } = KEPT;
	expect(readSession(before)).toEqual({ ...KEPT, size: null });
});

test("Takes nothing else for one", () => {
	const others = [
		...[null, "report.docx", [KEPT], {}],
		...[
			{ ...KEPT, name: 1 },
			{ ...KEPT, format: "pdf" },
			{ ...KEPT, hasUnsavedChanges: "no" },
		],
		...[
			{ ...KEPT, parts: [] },
			{ ...KEPT, parts: { "word/document.xml": 1 } },
		],
	];
	for (const other of others) expect(readSession(other)).toBeUndefined();
});

test.each([
	"document-options.json",
	"pictures/1.png",
	"document-files/1.png",
	`x/${PICTURE}`,
	`${PICTURE}/../words.json`,
	PICTURE.replace("0a", "0A"),
])("Takes no document that names a file which is not a document's: %s", (scratch) => {
	const parts = { ...KEPT.parts, "word/media/image2.png": { name: "a.png", scratch } };
	expect(readSession({ ...KEPT, parts })).toBeUndefined();
});

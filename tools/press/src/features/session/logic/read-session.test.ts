import { expect, test } from "vitest";
import { readSession } from "./read-session.ts";

const KEPT = {
	name: "report.docx",
	format: "docx",
	hasUnsavedChanges: true,
	parts: {
		"word/document.xml": "<w:document/>",
		"word/media/image1.png": { name: "photo.png", scratch: "pictures/1.png" },
	},
};

test("Reads a document that a session kept", () => {
	expect(readSession(KEPT)).toEqual(KEPT);
	const text = { ...KEPT, name: "notes.md", format: "md" };
	expect(readSession(text)).toEqual(text);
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

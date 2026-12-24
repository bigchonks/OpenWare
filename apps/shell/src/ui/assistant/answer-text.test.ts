import { expect, it } from "vitest";
import { blocksOf } from "./answer-text.ts";

const plain = (text: string) => ({ text, style: "plain" });

it("reads paragraphs, lines, bold and code", () => {
	expect(blocksOf("# Done\n\nI made **two** pages.\nSee `a.docx`.")).toEqual([
		{ kind: "paragraph", lines: [[plain("Done")]] },
		{
			kind: "paragraph",
			lines: [
				[plain("I made "), { text: "two", style: "bold" }, plain(" pages.")],
				[plain("See "), { text: "a.docx", style: "code" }, plain(".")],
			],
		},
	]);
});

it("reads lists, also with empty lines between their items", () => {
	expect(blocksOf("Changes:\n- One\n\n- Two\n\n1. First\n2) Second")).toEqual([
		{ kind: "paragraph", lines: [[plain("Changes:")]] },
		{ kind: "list", ordered: false, items: [[plain("One")], [plain("Two")]] },
		{ kind: "list", ordered: true, items: [[plain("First")], [plain("Second")]] },
	]);
});

it("keeps markup and half-written marks as text", () => {
	expect(blocksOf("<img src=x> **bo")).toEqual([
		{ kind: "paragraph", lines: [[plain("<img src=x> **bo")]] },
	]);
	expect(blocksOf("")).toEqual([]);
});

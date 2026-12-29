// @vitest-environment node
import { expect, it } from "vitest";
import { outlineLines } from "./outline-lines.ts";

function placed(placeholder: string | null, ...lines: readonly [string, number][]) {
	const paragraphs = lines.map(([text, level]) => ({ level, runs: text === "" ? [] : [{ text }] }));
	return { placeholder, text: { paragraphs } };
}

it("lists the paragraphs of a slide's body placeholders, and no other text", () => {
	const objects = [
		placed("title", ["Agenda", 1]),
		placed("obj", ["Results", 1], ["", 1], ["Plans", 2]),
		placed(null, ["Box", 1]),
		{ placeholder: "body", text: null },
	];
	expect(outlineLines(objects)).toEqual([
		{ text: "Results", level: 1 },
		{ text: "Plans", level: 2 },
	]);
});

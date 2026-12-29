// @vitest-environment node
import { expect, it } from "vitest";
import { linkedRanges } from "./linked-ranges.ts";

const run = (text: string, link: string | null = null) => ({ text, link });

it("joins the runs of a link in a paragraph, and counts paragraph ends", () => {
	const paragraphs = [
		{ runs: [run("ab"), run("cd", "one"), run("e", "one"), run("f", "two")] },
		{ runs: [run("g", "two")] },
	];
	expect(linkedRanges(paragraphs, (link) => link)).toEqual([
		{ start: 2, end: 5, link: "one" },
		{ start: 5, end: 6, link: "two" },
		{ start: 7, end: 8, link: "two" },
	]);
});

import { expect, test } from "vitest";
import { markName } from "./mark-name.ts";

const none = () => false;

test("names the bookmark of a heading after its text", () => {
	expect(markName("Chapter 4", none)).toBe("_Chapter_4");
	expect(markName("Q&A: été?", none)).toBe("_Q_A__été_");
	expect(markName("a".repeat(60), none)).toBe(`_${"a".repeat(39)}`);
});

test("numbers a name that is taken", () => {
	const taken = new Set(["_Notes", "_Notes_1"]);
	expect(markName("Notes", (name) => taken.has(name))).toBe("_Notes_2");
	const long = `_${"a".repeat(39)}`;
	expect(markName("a".repeat(60), (name) => name === long)).toBe(`_${"a".repeat(37)}_1`);
});

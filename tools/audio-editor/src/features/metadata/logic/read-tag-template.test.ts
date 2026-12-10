import { expect, test } from "vitest";
import { readTagTemplate } from "./read-tag-template.ts";
import { tagTemplate } from "./tag-template.ts";

test("a saved template reads back to the same tags", () => {
	const tags: [string, string][] = [
		["ARTIST", 'Tom & "Jerry" <3'],
		["MOOD", "calm"],
	];
	expect(readTagTemplate(tagTemplate(tags))).toEqual(tags);
});

test("text that is no template cannot be read", () => {
	expect(() => readTagTemplate("ARTIST=Openware")).toThrow();
});

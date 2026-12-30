import { expect, test } from "vitest";
import { reuseElements } from "./reuse-elements.ts";
import { element, type XmlElement } from "./xml.ts";

const paragraph = (text: string) => element("w:p", {}, [element("w:r", {}, [text])]);
const body = (...texts: string[]): XmlElement => element("w:body", {}, texts.map(paragraph));

test("An element that is as it was is the same one", () => {
	const before = body("One", "Two");
	expect(reuseElements(before, body("One", "Two"))).toBe(before);
});

test("What did not change is reused around what did", () => {
	const before = body("One", "Two", "Three");
	const after = reuseElements(before, body("New", "One", "Too", "Three"));
	expect(after).toEqual(body("New", "One", "Too", "Three"));
	expect(after.children[1]).toBe(before.children[0]);
	expect(after.children[2]).not.toBe(before.children[1]);
	expect(after.children[3]).toBe(before.children[2]);
});

test("Elements that read the same are each used once", () => {
	const before = body("", "One");
	const after = reuseElements(before, body("", "", "One"));
	expect(after.children[0]).not.toBe(after.children[1]);
});

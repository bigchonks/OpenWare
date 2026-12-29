// @vitest-environment node
import { describe, expect, it } from "vitest";
import { parseXml } from "./parse-xml.ts";
import { replaceText } from "./text-edit.ts";
import { writeXml } from "./xml.ts";

/** What typing `typed` over the characters from `start` to `end` makes of a text's paragraphs. */
function typeInto(paragraphs: string, start: number, end: number, typed: string) {
	const body = parseXml(new TextEncoder().encode(`<b><a:bodyPr/>${paragraphs}</b>`));
	const edited = replaceText(body, { start, end, typed, slideNumber: 7 });
	const xml = new TextDecoder().decode(writeXml(edited.body));
	return { xml: /<a:bodyPr\/>(.*)<\/b>/.exec(xml)?.[1], cursor: edited.cursor };
}

const run = (text: string, properties = "") => `<a:r>${properties}<a:t>${text}</a:t></a:r>`;
const BOLD = '<a:rPr b="1"/>';

describe("replaceText", () => {
	it("types into a run as part of it", () => {
		expect(typeInto(`<a:p>${run("Bx", BOLD)}</a:p>`, 1, 1, "o")).toEqual({
			xml: `<a:p>${run("Box", BOLD)}</a:p>`,
			cursor: 2,
		});
	});

	it("gives typed text the formatting of the text it replaces", () => {
		const text = `<a:p>${run("One ")}${run("two", BOLD)}</a:p>`;
		expect(typeInto(text, 4, 7, "three").xml).toBe(
			`<a:p>${run("One ")}${run("three", BOLD)}</a:p>`,
		);
	});

	it("splits a paragraph with its properties, and joins paragraphs", () => {
		const list = '<a:pPr lvl="1"/>';
		expect(typeInto(`<a:p>${list}${run("ab")}</a:p>`, 1, 1, "\n")).toEqual({
			xml: `<a:p>${list}${run("a")}</a:p><a:p>${list}${run("b")}</a:p>`,
			cursor: 2,
		});
		const three = `<a:p>${run("ab")}</a:p><a:p>${run("c")}</a:p><a:p>${run("de")}</a:p>`;
		expect(typeInto(three, 1, 6, "-")).toEqual({ xml: `<a:p>${run("a-e")}</a:p>`, cursor: 2 });
	});

	it("keeps the formatting of a text that is emptied", () => {
		expect(typeInto(`<a:p>${run("ab", BOLD)}</a:p>`, 0, 2, "").xml).toBe(
			'<a:p><a:endParaRPr b="1"/></a:p>',
		);
		expect(typeInto('<a:p><a:endParaRPr b="1"/></a:p>', 0, 0, "a").xml).toBe(
			`<a:p>${run("a", BOLD)}<a:endParaRPr b="1"/></a:p>`,
		);
	});

	it("raises the list level with a tab at a paragraph's start and types one elsewhere", () => {
		expect(typeInto(`<a:p>${run("a")}</a:p>`, 0, 0, "\t")).toEqual({
			xml: `<a:p><a:pPr lvl="1"/>${run("a")}</a:p>`,
			cursor: 0,
		});
		expect(typeInto(`<a:p>${run("a")}</a:p>`, 1, 1, "\t").xml).toBe(`<a:p>${run("a\t")}</a:p>`);
	});

	it("types line breaks, and leaves out what XML cannot hold", () => {
		expect(typeInto(`<a:p>${run("a")}</a:p>`, 1, 1, "\u0000\vb\r\nc")).toEqual({
			xml: `<a:p>${run("a")}<a:br/>${run("b")}</a:p><a:p>${run("c")}</a:p>`,
			cursor: 5,
		});
	});

	it("keeps a slide number field unless it is cut", () => {
		const field = '<a:fld type="slidenum"><a:t>1</a:t></a:fld>';
		expect(typeInto(`<a:p>${field}</a:p>`, 1, 1, "!").xml).toBe(`<a:p>${field}${run("!")}</a:p>`);
	});
});

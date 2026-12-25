import { describe, expect, it } from "vitest";
import { readInline } from "./inline.ts";
import { retypeParagraph } from "./retype-text.ts";
import { element, type XmlElement, xmlText } from "./xml.ts";

const STAMP = { author: "Sam", date: "2026-01-02T03:04:05Z" };
const BOLD = element("w:rPr", {}, [element("w:b")]);

function run(text: string, ...properties: XmlElement[]): XmlElement {
	return element("w:r", {}, [...properties, element("w:t", {}, [text])]);
}

/** A paragraph with its text from `from` to `to`, which stands in one run, in capitals. */
function inCapitals(
	content: XmlElement[],
	[from, to]: readonly [number, number],
	stamp?: typeof STAMP,
): XmlElement {
	const paragraph = element("w:p", {}, content);
	const { pieces, text } = readInline(paragraph);
	const holder = pieces.find(
		(piece) => piece.start <= from && to <= piece.start + piece.text.length,
	);
	if (holder?.run === undefined) throw new Error("No run holds the stretch");
	const change = { from, to, run: holder.run, text: text.slice(from, to).toUpperCase() };
	return retypeParagraph(paragraph, [change], stamp);
}

/** The text of a paragraph with each change it holds, such as [ins New]. */
function described(paragraph: XmlElement): string {
	return readInline(paragraph)
		.pieces.map(({ text, change }) => (change === "none" ? text : `[${change} ${text}]`))
		.join("");
}

describe("retypeParagraph", () => {
	it("keeps the bookmark around a word and the word's formatting", () => {
		const start = element("w:bookmarkStart", { "w:id": 1, "w:name": "Mark" });
		const end = element("w:bookmarkEnd", { "w:id": 1 });
		const before = [run("a "), start, run("fox", BOLD), end, run(" b")];
		const written = xmlText(inCapitals(before, [2, 5]));
		expect(written).toMatch(
			/<w:bookmarkStart[^>]*><w:r><w:rPr><w:b\/><\/w:rPr><w:t[^>]*>FOX<.*<w:bookmarkEnd/,
		);
	});

	it("tracks the change inside a link", () => {
		const link = element("w:hyperlink", { "w:anchor": "Mark" }, [run("fox", BOLD)]);
		const changed = inCapitals([run("a "), link], [2, 5], STAMP);
		expect(described(changed)).toBe("a [deleted fox][inserted FOX]");
		expect(xmlText(changed)).toMatch(
			/<w:hyperlink[^>]*><w:del.*<w:ins.*<w:b\/>.*FOX.*<\/w:hyperlink>/,
		);
	});

	it("changes the author's own insertion without a record", () => {
		const own = element("w:ins", { "w:author": "Sam" }, [run("quick fox")]);
		expect(described(inCapitals([own], [6, 9], STAMP))).toBe("[inserted quick FOX]");
	});

	it("parts another author's insertion around the new text", () => {
		const other = element("w:ins", { "w:author": "Ada" }, [run("a quick fox")]);
		const changed = inCapitals([other], [2, 7], STAMP);
		expect(described(changed)).toBe("[inserted a ][deleted quick][inserted QUICK][inserted  fox]");
		expect(xmlText(changed)).not.toMatch(/<w:ins[^>]*>(?:(?!<\/w:ins>).)*<w:ins/);
	});
});

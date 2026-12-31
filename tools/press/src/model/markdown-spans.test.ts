import { expect, test } from "vitest";
import { type MarkdownReferences, readSpans } from "./markdown-spans.ts";

const NONE: MarkdownReferences = new Map();

/** The parts of a paragraph as text, each after the letters of its looks. */
function parts(source: string, references = NONE): string[] {
	return readSpans(source, references).map(({ text, bold, italic, strike, code, link }) => {
		const looks = [bold && "b", italic && "i", strike && "s", code && "c", link && "l"];
		return `${looks.filter(Boolean).join("")}:${text}`;
	});
}

test("Reads marks alone and in one another", () => {
	expect(parts("Some **bold** text.")).toEqual([":Some ", "b:bold", ": text."]);
	expect(parts("*a **b** c*")).toEqual(["i:a ", "bi:b", "i: c"]);
	expect(parts("***a** b*")).toEqual(["bi:a", "i: b"]);
	expect(parts("***both***")).toEqual(["bi:both"]);
	expect(parts("~~gone~~ __strong__ _soft_")).toEqual(["s:gone", ": ", "b:strong", ": ", "i:soft"]);
});

test("Keeps signs that are no marks", () => {
	const plain = ["2 * 3 * 4", "a_file_name.txt", "**open", "~5 to ~6", "a ] b [ c", "`tick"];
	for (const text of plain) expect(parts(text)).toEqual([`:${text}`]);
	expect(parts("\\*not\\* 1\\. \\\\")).toEqual([":*not* 1. \\"]);
	expect(parts('<b title="*x*">*y*</b>')).toEqual([':<b title="*x*">', "i:y", ":</b>"]);
});

test("Reads code, in which nothing is a mark", () => {
	expect(parts("Run `a *b* c` now")).toEqual([":Run ", "c:a *b* c", ": now"]);
	expect(parts("`` a`b ``")).toEqual(["c:a`b"]);
});

test("Reads where lines end", () => {
	expect(parts("one\ntwo  \nthree\\\nfour")).toEqual([":one two\vthree\vfour"]);
});

test("Reads links with their addresses", () => {
	const links = (source: string, references = NONE) =>
		readSpans(source, references).flatMap(({ text, link }) => (link ? [[text, link]] : []));
	const link = (address: string, title?: string) => ({ address, title });
	expect(links('[a](https://a.example/x_(y) "T")')).toEqual([
		["a", link("https://a.example/x_(y)", "T")],
	]);
	expect(links("[a](b\\(c)")).toEqual([["a", link("b(c")]]);
	expect(links("<https://a.example>")).toEqual([["https://a.example", link("https://a.example")]]);
	expect(links("[![logo](logo.png)](https://a.example)")).toEqual([
		["logo", link("https://a.example")],
	]);
	expect(links("[](empty.html)")).toEqual([["empty.html", link("empty.html")]]);
	const references = new Map([["the site", link("https://a.example")]]);
	expect(links("[here][The  Site] and [the site]", references)).toEqual([
		["here", link("https://a.example")],
		["the site", link("https://a.example")],
	]);
	expect(parts("*[foo*](b)")).toEqual([":*", "l:foo*"]);
});

test("Reads long rows of signs that match nothing in little time", { timeout: 30_000 }, () => {
	const count = 20_000;
	const sources = ["*a ", "a* ", "*a _b ", "[", "](", "[a](", "`a``", "<a ", "\\"];
	const start = performance.now();
	for (const source of sources)
		readSpans(source.repeat(count), new Map([["x", { address: "x", title: undefined }]]));
	expect(performance.now() - start).toBeLessThan(10_000);
});

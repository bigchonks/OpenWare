// @vitest-environment node
import { describe, expect, it } from "vitest";
import { parseXml } from "./parse-xml.ts";
import { textInside, writeXml } from "./xml.ts";

const parse = (source: string) => parseXml(new TextEncoder().encode(source));

describe("parseXml", () => {
	it("reads what writeXml writes", () => {
		const source = `<a:p x="1 &lt; 2 &quot;&#10;"><a:t> a &amp; b </a:t><a:br/></a:p>`;
		const root = parse(source);
		expect(root.attributes.x).toBe('1 < 2 "\n');
		expect(parseXml(writeXml(root))).toEqual(root);
	});

	it("reads entities, character data and comments", () => {
		const root = parse("<?xml version='1.0'?><!-- c --><t>&#65;&#x1F600;<![CDATA[<b>]]></t>");
		expect(textInside(root)).toBe("A😀<b>");
	});

	it("refuses what is not well formed, declares a document type or nests without end", () => {
		const deep = "<a>".repeat(1000) + "</a>".repeat(1000);
		for (const source of ["", "text", "<a>", "<a></b>", "<a/><b/>", "<!DOCTYPE a><a/>", deep]) {
			expect(() => parse(source), source.slice(0, 20)).toThrow();
		}
	});
});

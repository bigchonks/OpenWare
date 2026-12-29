// @vitest-environment node
import { describe, expect, it } from "vitest";
import { isSvg, sizedSvg, svgSize } from "./svg-root.ts";

const encode = (text: string) => new TextEncoder().encode(text);
const sizeOf = (attributes: string) => svgSize(encode(`<svg ${attributes}><g/></svg>`));

describe("svgSize", () => {
	it("reads lengths in their units", () => {
		expect(sizeOf('width="2in" height="24pt"')).toEqual({ width: 192, height: 32 });
	});

	it("takes the view box for what is missing or a share", () => {
		expect(sizeOf('width="100%" height="100%" viewBox="0 0 40 20"')).toEqual({
			width: 40,
			height: 20,
		});
		expect(sizeOf("height='10' viewBox='0 0 40 20'")).toEqual({ width: 20, height: 10 });
		expect(sizeOf('stroke-width="4"')).toEqual({ width: 300, height: 150 });
	});
});

it("finds the svg element after a document type with entities", () => {
	const type = '<!DOCTYPE svg PUBLIC "x" "y" [ <!ENTITY ns "http://a.b/"> ]>';
	expect(isSvg(encode(`<?xml version="1.0"?>\n<!-- <svg> -->${type}\n<svg/>`))).toBe(true);
	expect(isSvg(encode("<html><svg/></html>"))).toBe(false);
});

it("refuses a file of many comments at once", () => {
	expect(isSvg(encode("<!-- a -->".repeat(5000)))).toBe(false);
});

it("gives a picture without a size one in pixels", () => {
	const sized = sizedSvg(encode('<svg width="100%" viewBox="0 0 40 20"><g width="3"/></svg>'));
	expect(new TextDecoder().decode(sized)).toMatch(
		/^<svg width="40" height="20"\s+viewBox="0 0 40 20"><g width="3"\/><\/svg>$/,
	);
});

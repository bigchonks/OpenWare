import { expect, test } from "vitest";
import { samplePicture } from "./sample-picture.ts";

const LOOK = { size: 10, colour: "#112233" };

function markupOf(sample: Parameters<typeof samplePicture>[0]): string {
	return decodeURIComponent(samplePicture(sample).replace("data:image/svg+xml,", ""));
}

test("A footer's line stands above its text and a header's below", () => {
	const sample = { texts: [], line: { width: 1, colour: "#445566" } };
	expect(markupOf({ ...sample, isLineAbove: true })).toContain('y1="5"');
	expect(markupOf({ ...sample, isLineAbove: false })).toContain('y1="27"');
});

test("Text is written as text, whatever characters it has", () => {
	const pieces = [{ ...LOOK, text: "a<b>&" }];
	const markup = markupOf({ texts: [{ at: "right", pieces }], isLineAbove: false });
	expect(markup).toContain(">a&lt;b&gt;&amp;</tspan>");
	expect(markup).toContain('text-anchor="end"');
});

test("Capitals, bold and shading are drawn", () => {
	const pieces = [{ ...LOOK, text: "title", capitals: true, bold: true }];
	const markup = markupOf({ texts: [{ at: "left", pieces }], fill: "#778899", isLineAbove: false });
	expect(markup).toContain(">TITLE</tspan>");
	expect(markup).toContain('font-weight="bold"');
	expect(markup).toContain('fill="#778899"');
});

import { expect, test } from "vitest";
import { linesHtml } from "./lines-html.ts";

test("Each line is a paragraph whose signs are no tags", () => {
	expect(linesHtml("a < b & c\nd", "k1")).toBe(
		'<div data-press-copy="k1"><p>a &lt; b &amp; c</p><p>d</p></div>',
	);
});

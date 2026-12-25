import { expect, test } from "vitest";
import { htmlLines } from "./html-lines.ts";

test("Each block of web content is a line, without what holds nothing to read", () => {
	const page = `<!DOCTYPE html><html><head><title>No</title></head><body>
		<!-- no --><h1>One</h1>
		<p class="a>b">Two <b>three</b>
			four</p><script>if (a < b) no();</script>five<br/>six
		<ul><li>seven</li><li>eight</li></ul></body></html>`;
	expect(htmlLines(page)).toBe("One\nTwo three four\nfive\nsix\nseven\neight");
});

test("A row is a line with a tab between its cells", () => {
	const table = "<table><tr><td>a</td><td>b</td></tr><tr><th>c</th><td></td></tr></table>";
	expect(htmlLines(table)).toBe("a\tb\nc");
});

test("References become characters, and those that name none stay", () => {
	expect(htmlLines("a &lt;b&gt; &amp;lt; &#8364;&#x41; &nope; &#0; 1 < 2")).toBe(
		"a <b> &lt; €A &nope; &#0; 1 < 2",
	);
});

test("Content that never ends is read all the same", () => {
	expect(htmlLines("one<!-- two")).toBe("one");
	expect(htmlLines(`${'<a "'.repeat(20_000)}end`)).toContain("end");
});

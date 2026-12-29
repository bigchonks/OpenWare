import { expect, test } from "vitest";
import { builtInTheme } from "./built-in-themes.ts";
import { styleSetSample } from "./style-set-sample.ts";
import { builtInStyleSet, type StyleSetName } from "./style-sets.ts";
import { readTheme } from "./theme.ts";
import { element } from "./xml.ts";

const TEXTS = { Title: "Title <1>", "Heading 1": "First", "Heading 2": "Second" };
const THEME = readTheme(builtInTheme("Openware"));

function markup(root: Parameters<typeof styleSetSample>[0]): string {
	return decodeURIComponent(styleSetSample(root, THEME, TEXTS));
}

const sample = (name: StyleSetName) => markup(builtInStyleSet(name, THEME));

test("A sample shows the colours, the capitals and the shading of its set", () => {
	expect(sample("Openware")).toContain(">Title &lt;1&gt;</text>");
	expect(sample("Capitals")).toMatch(/fill="#EA580C"[^>]*>FIRST</);
	expect(sample("Banner")).toMatch(/<rect [^>]*fill="#2563EB"\/><text [^>]*fill="#FFFFFF"/);
	expect(sample("Manuscript")).toMatch(/text-anchor="middle"[^>]*font-weight="bold"/);
});

test("A set without the styles shows its text alone", () => {
	expect(markup(element("w:styles"))).not.toContain("<text");
});

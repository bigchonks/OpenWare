import { readFileSync } from "node:fs";
import { themeFor } from "@suite/tool-sdk";
import { expect, test } from "vitest";

const dark = themeFor("dark");
const light = themeFor("light");
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

/** The body of the rule with exactly this selector. */
function ruleBody(source: string, selector: string): string {
	return source.split(`\n${selector} {`)[1]?.split("}")[0] ?? "";
}

function declaredTokens(body: string): Record<string, string> {
	const declarations = body.matchAll(/--suite-([a-z0-9-]+):\s*([^;]+);/g);
	return Object.fromEntries([...declarations].map((match) => [match[1], match[2]?.trim()]));
}

test("the first-paint fallbacks equal the dark theme", () => {
	const fallbacks = ruleBody(read("./tokens.css"), ":root");
	expect(declaredTokens(fallbacks)).toEqual(dark.tokens);
	expect(fallbacks).toContain("color-scheme: dark;");
});

test("the light first paint overrides every token that differs from dark, with the light value", () => {
	const overrides = ruleBody(read("./tokens.css"), ':root[data-theme="light"]');
	const differing = Object.entries(light.tokens).filter(
		([name, value]) => dark.tokens[name] !== value,
	);
	expect(declaredTokens(overrides)).toEqual(Object.fromEntries(differing));
	expect(overrides).toContain("color-scheme: light;");
});

test("the page colour matches the dark background", () => {
	const html = read("../../index.html");
	expect(html).toContain(`<meta name="theme-color" content="${dark.tokens.bg}" />`);
	expect(html).toContain('<meta name="color-scheme" content="dark light" />');
});

test("the page runs the first-paint script after the page colour it may change", () => {
	const html = read("../../index.html");
	const script = html.indexOf('<script src="/theme-init.js"></script>');
	expect(script).toBeGreaterThan(html.indexOf('<meta name="theme-color"'));
	expect(script).toBeLessThan(html.indexOf("</head>"));
});

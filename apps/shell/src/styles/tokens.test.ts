import { readFileSync } from "node:fs";
import { themeFor } from "@suite/tool-sdk";
import { expect, test } from "vitest";

const dark = themeFor("dark");
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

function declaredTokens(source: string): Record<string, string> {
	const declarations = source.matchAll(/--suite-([a-z0-9-]+):\s*([^;]+);/g);
	return Object.fromEntries([...declarations].map((match) => [match[1], match[2]?.trim()]));
}

test("the first-paint fallbacks equal the dark theme", () => {
	const css = read("./tokens.css");
	expect(declaredTokens(css)).toEqual(dark.tokens);
	expect(css).toContain("color-scheme: dark;");
});

test("the page colour matches the dark background", () => {
	const html = read("../../index.html");
	expect(html).toContain(`<meta name="theme-color" content="${dark.tokens.bg}" />`);
	expect(html).toContain('<meta name="color-scheme" content="dark light" />');
});

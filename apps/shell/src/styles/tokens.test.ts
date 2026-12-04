import { readFileSync } from "node:fs";
import { themeFor } from "@openware/tool-sdk";
import { expect, test } from "vitest";

const dark = themeFor("dark");
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

function declaredTokens(source: string): Record<string, string> {
	const declarations = source.matchAll(/--openware-([a-z0-9-]+):\s*([^;]+);/g);
	return Object.fromEntries([...declarations].map((match) => [match[1], match[2]?.trim()]));
}

test("the shell's tokens equal the dark theme", () => {
	const tokens = read("./tokens.css");
	expect(declaredTokens(tokens)).toEqual(dark.tokens);
	expect(tokens).toContain("color-scheme: dark;");
});

test("the page declares the dark scheme and the dark background", () => {
	const html = read("../../index.html");
	expect(html).toContain(`<meta name="theme-color" content="${dark.tokens.bg}" />`);
	expect(html).toContain('<meta name="color-scheme" content="dark" />');
});

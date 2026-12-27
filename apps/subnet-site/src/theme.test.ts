import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

const at = (path: string) => new URL(path, import.meta.url);
const read = (path: string) => readFileSync(at(path), "utf8");

// Openware theme, as @openware/tool-sdk publishes it for surfaces that are not built with the SDK.
const theme = JSON.parse(read("../../../packages/tool-sdk/styles/theme.json")) as Record<
	"light" | "dark",
	Record<string, string>
>;
const tokens = read("./tokens.css");
const styles = readdirSync(at("./styles"))
	.map((file) => read(`./styles/${file}`))
	.join("\n");
const DARK = "@media (prefers-color-scheme: dark) {";

function declared(source: string): Record<string, string> {
	const declarations = source.matchAll(/--openware-([a-z0-9-]+):\s*([^;]+);/g);
	return Object.fromEntries([...declarations].map((match) => [match[1], match[2]?.trim()]));
}

const light = declared(tokens.split(DARK)[0] ?? "");
const dark = declared(tokens.split(DARK)[1] ?? "");
const used = new Set(
	[...styles.matchAll(/var\(--openware-([a-z0-9-]+)\)/g)].map((match) => match[1]),
);

test("the stylesheet takes every colour from a token", () => {
	expect(styles).not.toMatch(/:[^;{}]*(#[0-9a-f]{3,8}\b|rgb\(|hsl\()[^;{}]*;/i);
});

test("the tokens declared are the ones the stylesheet uses", () => {
	expect(Object.keys(light).sort()).toEqual([...used].sort());
});

test("each token has the light theme's value", () => {
	expect(Object.keys(light)).not.toHaveLength(0);
	for (const [name, value] of Object.entries(light))
		expect([name, value]).toEqual([name, theme.light[name]]);
});

test("the dark scheme overrides every token that differs in the dark theme, with its value", () => {
	const differing = Object.keys(light).filter((name) => theme.dark[name] !== theme.light[name]);
	expect(dark).toEqual(Object.fromEntries(differing.map((name) => [name, theme.dark[name]])));
});

test("the page follows the system's colour scheme", () => {
	expect(tokens).toContain("color-scheme: light dark;");
});

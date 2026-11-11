import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { themeFor } from "./theme.ts";

const PUBLISHED_NAMES = [
	"bg",
	"surface",
	"surface-raised",
	"surface-sunken",
	"surface-hover",
	"surface-active",
	"overlay",
	"text",
	"text-muted",
	"text-subtle",
	"text-inverse",
	"border",
	"border-strong",
	"accent",
	"accent-text",
	"accent-hover",
	"accent-active",
	"accent-subtle",
	"accent-fill",
	"accent-fill-hover",
	"accent-fill-active",
	"accent-fill-text",
	"focus",
	"danger",
	"danger-subtle",
	"danger-fill",
	"danger-fill-hover",
	"danger-fill-active",
	"danger-fill-text",
	"success",
	"success-subtle",
	"warning",
	"warning-subtle",
	"info",
	"info-subtle",
	"shadow-small",
	"shadow",
	"shadow-large",
	"font-sans",
	"font-mono",
	"font-size-xs",
	"font-size-sm",
	"font-size-md",
	"font-size-lg",
	"font-size-xl",
	"font-size-2xl",
	"font-size-3xl",
	"font-size-4xl",
	"font-weight-regular",
	"font-weight-medium",
	"font-weight-bold",
	"line-height-tight",
	"line-height",
	"radius-small",
	"radius",
	"radius-large",
	"radius-full",
	"space-1",
	"space-2",
	"space-3",
	"space-4",
	"space-5",
	"space-6",
	"space-8",
	"space-10",
	"space-12",
	"space-16",
	"control-height-small",
	"control-height",
	"control-height-large",
	"duration-fast",
	"duration",
	"easing",
	"z-header",
	"z-modal",
	"z-toast",
];

const TEXT = 4.5;
const NON_TEXT = 3;
const SURFACES = ["bg", "surface", "surface-raised", "surface-sunken"];
const STATUSES = ["danger", "success", "warning", "info"];

const PAIRS: [foreground: string, backgrounds: string[], minimum: number][] = [
	["text", [...SURFACES, "surface-hover", "surface-active", "accent-subtle"], TEXT],
	["text-muted", [...SURFACES, "surface-hover", "surface-active"], TEXT],
	["text-subtle", ["bg", "surface", "surface-sunken"], TEXT],
	["text-inverse", ["text", ...STATUSES], TEXT],
	["accent-text", ["accent", "accent-hover", "accent-active"], TEXT],
	["accent-fill-text", ["accent-fill", "accent-fill-hover", "accent-fill-active"], TEXT],
	["danger-fill-text", ["danger-fill", "danger-fill-hover", "danger-fill-active"], TEXT],
	["accent", ["bg", "surface", "surface-raised", "surface-hover", "accent-subtle"], TEXT],
	...STATUSES.map((status): [string, string[], number] => [
		status,
		[`${status}-subtle`, "bg", "surface", "surface-raised", "surface-hover"],
		TEXT,
	]),
	["text", STATUSES.map((status) => `${status}-subtle`), TEXT],
	["border-strong", [...SURFACES, "surface-hover"], NON_TEXT],
	["focus", [...SURFACES, "surface-hover"], NON_TEXT],
];

function luminance(hex: string): number {
	if (!/^#[0-9a-f]{6}$/.test(hex)) throw new Error(`${hex} is not a six digit hex colour`);
	const [r = 0, g = 0, b = 0] = [1, 3, 5].map((start) => {
		const channel = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
		return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(first: string, second: string): number {
	const [lighter = 0, darker = 0] = [luminance(first), luminance(second)].sort((a, b) => b - a);
	return (lighter + 0.05) / (darker + 0.05);
}

describe.each(["dark", "light"] as const)("the %s theme", (mode) => {
	const { tokens } = themeFor(mode);
	const token = (name: string): string => tokens[name] ?? `missing ${name}`;
	const cases = PAIRS.flatMap(([foreground, backgrounds, minimum]) =>
		backgrounds.map((background) => [foreground, background, minimum] as const),
	);

	test("keeps every published token name", () => {
		expect(Object.keys(tokens)).toEqual(expect.arrayContaining(PUBLISHED_NAMES));
	});

	test.each(cases)("%s on %s reaches %d:1", (foreground, background, minimum) => {
		expect(contrast(token(foreground), token(background))).toBeGreaterThanOrEqual(minimum);
	});
});

test("both themes define the same token names", () => {
	expect(Object.keys(themeFor("light").tokens).sort()).toEqual(
		Object.keys(themeFor("dark").tokens).sort(),
	);
});

test("styles/theme.json holds both themes' tokens, which native tools read at build time", () => {
	const file = JSON.parse(readFileSync(new URL("../styles/theme.json", import.meta.url), "utf8"));
	expect(file).toEqual({ light: themeFor("light").tokens, dark: themeFor("dark").tokens });
});

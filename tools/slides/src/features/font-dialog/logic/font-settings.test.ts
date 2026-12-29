// @vitest-environment node
import { expect, it } from "vitest";
import { fontSettings } from "./font-settings.ts";

const plain = {
	size: 18,
	bold: false,
	italic: false,
	strike: "noStrike",
	offset: 0,
	caps: "none",
	isLevel: false,
	spacing: 0,
	kerning: 0,
};

it("shows text as it is until something is typed", () => {
	expect(fontSettings(plain, {})).toMatchObject({
		style: "Regular",
		size: 18,
		superscript: false,
		offset: 0,
		spacing: "Normal",
		by: 0,
		kerning: false,
	});
	const styled = { ...plain, bold: true, italic: true, offset: -40, spacing: -1.5, kerning: 14 };
	expect(fontSettings(styled, {})).toMatchObject({
		style: "Bold Italic",
		subscript: true,
		offset: -40,
		spacing: "Condensed",
		by: 1.5,
		kerning: true,
		kerningFrom: 14,
	});
});

it("gives Offset its usual number as Superscript and Subscript are checked", () => {
	expect(fontSettings(plain, { superscript: true }).offset).toBe(30);
	const raised = { ...plain, offset: 50 };
	expect(fontSettings(raised, { subscript: true })).toMatchObject({
		superscript: false,
		subscript: true,
		offset: -25,
	});
	expect(fontSettings(raised, { subscript: false }).offset).toBe(50);
	expect(fontSettings(raised, { superscript: false }).offset).toBe(0);
});

it("tells Superscript from Subscript by the sign of an offset", () => {
	expect(fontSettings(plain, { superscript: true, offset: -10 })).toMatchObject({
		superscript: false,
		subscript: true,
		offset: -10,
	});
	expect(fontSettings(plain, { superscript: true, offset: 0 })).toMatchObject({
		superscript: true,
		offset: 0,
	});
});

it("clears the effect that the one checked excludes", () => {
	const struck = { ...plain, strike: "sngStrike", caps: "all" };
	expect(fontSettings(struck, { doubleStrikethrough: true, smallCaps: true })).toMatchObject({
		strikethrough: false,
		doubleStrikethrough: true,
		smallCaps: true,
		allCaps: false,
	});
});

it("spaces characters by a point until a person says", () => {
	expect(fontSettings(plain, { spacing: "Expanded" }).by).toBe(1);
	expect(fontSettings(plain, { by: 4 })).toMatchObject({ spacing: "Expanded", by: 4 });
	expect(fontSettings({ ...plain, spacing: 3 }, { spacing: "Normal" }).by).toBe(0);
});

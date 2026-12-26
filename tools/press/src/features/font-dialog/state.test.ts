// @vitest-environment node
// jsdom has a TextEncoder of another realm, whose bytes are no Uint8Array of the tests.

import { createFakePlatform } from "@openware/tool-sdk/testing";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

type Session = Awaited<ReturnType<typeof createSession>>;
type Settings = Readonly<Record<string, unknown>>;

let session: Session;

beforeEach(async () => {
	session = await createSession();
	await session.run("text.type", { text: "One two" });
	await session.run("select.all");
});

async function shown(settings: Settings = {}, of = session): Promise<Settings> {
	const read = await of.run("dialog.settings", { command: "format.font", settings });
	return { ...(read as Settings) };
}

const format = (args: Settings) => session.run("format.font", args);

test("A setting brings along what it needs", async () => {
	expect(await shown({ spacing: "Condensed" })).toMatchObject({ spacingBy: 1 });
	expect(await shown({ position: "Lowered" })).toMatchObject({ positionBy: 3 });
	expect(await shown({ kerning: true })).toMatchObject({ kerningFrom: 1 });
	expect(await shown({ spacingBy: 4 })).toMatchObject({ spacing: "Expanded", spacingBy: 4 });
	expect(await shown({ allCaps: true })).toMatchObject({ allCaps: true, smallCaps: false });
	expect(await shown({ underlineColour: "Red" })).toMatchObject({ underline: "Single" });
});

test("A distance alone keeps the way that text is moved already", async () => {
	await format({ spacing: "Condensed", position: "Lowered" });
	await format({ spacingBy: 2, positionBy: 5 });
	expect(await shown()).toMatchObject({
		...{ spacing: "Condensed", spacingBy: 2, position: "Lowered", positionBy: 5 },
	});
	await format({ spacing: "Normal", position: "Normal" });
	expect(await shown()).toMatchObject({ spacingBy: null, positionBy: null });
});

test("An effect takes the place of the one it excludes, even where both are told", async () => {
	await format({ subscript: true, doubleStrikethrough: true, allCaps: true });
	await format({ superscript: true, subscript: false });
	await format({ strikethrough: true, doubleStrikethrough: false });
	await format({ smallCaps: true, allCaps: false });
	expect(await shown()).toMatchObject({
		...{ superscript: true, subscript: false, strikethrough: true, doubleStrikethrough: false },
		...{ smallCaps: true, allCaps: false },
	});
});

test("Every value out of range is a problem that changes nothing", async () => {
	const before = session.state().body;
	const wrong = [
		...[{ size: 0 }, { size: 1639 }, { size: Number.NaN }, { scale: 601 }, { spacingBy: -1 }],
		...[{ positionBy: 1585 }, { kerningFrom: 0 }, { stylisticSet: 21 }, { stylisticSet: "2" }],
		...[{ font: "" }, { style: "Heavy" }, { underlineColour: "Mud" }, { ligatures: "Some" }],
		...[{ hidden: "yes" }, { sizes: 3 }, { size: null }],
	];
	for (const args of wrong) await expect(format(args)).rejects.toThrow();
	await expect(format({ size: 0 })).rejects.toThrow("The number must be between 1 and 1638.");
	await expect(session.run("text.underline-style", { style: "Zigzag" })).rejects.toThrow();
	await expect(session.run("text.typography", { numberForms: 1 })).rejects.toThrow();
	expect(session.state().body).toEqual(before);
});

test("OK is one step of Undo, and with nothing set it is none", async () => {
	const before = session.state().undo;
	await format({});
	expect(session.state().undo).toEqual(before);
	await format({ size: 20, style: "Bold", underline: "Wave" });
	await session.run("edit.undo");
	expect(await shown()).toMatchObject({ size: 12, style: "Regular", underline: "(none)" });
});

test("An underline's colour stays with another style, and a colour alone underlines", async () => {
	const underline = (args: Settings) => session.run("text.underline-style", args);
	await underline({ colour: "Accent 2" });
	expect(await shown()).toMatchObject({ underline: "Single", underlineColour: "Accent 2" });
	await underline({ style: "Dash" });
	expect(await shown()).toMatchObject({ underline: "Dash", underlineColour: "Accent 2" });
	await underline({ colour: "Automatic" });
	expect(await shown()).toMatchObject({ underline: "Dash", underlineColour: "Automatic" });
	await session.run("text.double-underline");
	await session.run("text.double-underline");
	expect(await shown()).toMatchObject({ underline: "(none)" });
});

test("The toggles read as pressed while they are on", async () => {
	await session.run("text.small-caps", { on: true });
	await session.run("text.hidden");
	expect(session.state().pressed).toEqual(expect.arrayContaining(["Small Caps", "Hidden"]));
	await session.run("text.small-caps", { on: false });
	expect(session.state().pressed).not.toContain("Small Caps");
});

test("Settings survive saving and opening", async () => {
	const settings = {
		...{ font: "+Heading", style: "Bold Italic", underline: "Dot dot dash heavy" },
		...{ underlineColour: "#123456", ligatures: "Historical and Discretionary" },
		...{ numberForms: "Lining", numberSpacing: "Proportional", stylisticSet: 7 },
		...{ contextualAlternates: true, scale: 150, kerning: true, kerningFrom: 9 },
	};
	await format(settings);
	const saved = await session.save();
	const again = await createSession();
	await again.open([saved]);
	await again.run("select.all");
	expect(await shown({}, again)).toMatchObject(settings);
});

test("New documents keep the default font of this device, also in a later session", async () => {
	const own = createFakePlatform({ capabilities: ["storage.scratch"] });
	const first = await createSession(own.openware);
	const settings = { font: "Lato", size: 14, style: "Italic" };
	await first.run("format.font-default", { settings, scope: "new-documents" });
	const later = createFakePlatform({ capabilities: ["storage.scratch"] });
	for (const [path, data] of own.scratch) later.scratch.set(path, data);
	const second = await createSession(later.openware);
	await second.run("text.type", { text: "New" });
	expect(await shown({}, second)).toMatchObject(settings);
	later.scratch.set("new-documents/font.json", new TextEncoder().encode('{"size":-4}').buffer);
	const third = await createSession(later.openware);
	expect(await shown({}, third)).toMatchObject({ size: 12, style: "Regular" });
});

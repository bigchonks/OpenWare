// @vitest-environment node
// jsdom has a TextEncoder of another realm, whose bytes are no Uint8Array of the tests.

import { createFakePlatform } from "@openware/tool-sdk/testing";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

const COLOURS = "design.colours";
const FONTS = "design.fonts";
const EFFECTS = "design.effects";
const CREATE_COLOURS = "design.create-theme-colours";
const CREATE_FONTS = "design.create-theme-fonts";
const DELETE = "design.delete-scheme";
const PART = "word/theme/theme1.xml";
const PATH = "theme-schemes.json";

type Session = Awaited<ReturnType<typeof createSession>>;

let session: Session;

beforeEach(async () => {
	session = await createSession();
});

const theme = (of = session) => of.state().document.theme;

const settingsOf = (command: string, settings?: Record<string, unknown>) =>
	session.run("dialog.settings", { command, settings });

/** Opens the document that is there with the text of its theme changed. */
async function reopen(change: (text: string) => string): Promise<void> {
	const parts = unzipSync((await session.save()).bytes);
	parts[PART] = strToU8(change(strFromU8(parts[PART] ?? new Uint8Array())));
	await session.open([{ name: "changed.docx", bytes: zipSync(parts) }]);
}

test("Each scheme is a step of Undo of its own and leaves the others", async () => {
	await session.run(COLOURS, { scheme: "Greyscale" });
	await session.run(FONTS, { scheme: "Ember" });
	await session.run(EFFECTS, { scheme: "Bold Lines" });
	expect(session.state().undo).toHaveLength(3);
	expect(theme()).toMatchObject({
		name: "Openware",
		colourScheme: "Greyscale",
		colours: { dark2: "#212121", accent6: "#424242", followedHyperlink: "#9E9E9E" },
		fonts: { heading: "Playfair Display", body: "Source Sans 3" },
		effects: "Bold Lines",
	});
	await session.run(EFFECTS, { scheme: "Bold Lines" });
	expect(session.state().undo).toHaveLength(3);
	for (const _ of [COLOURS, FONTS, EFFECTS]) await session.run("edit.undo");
	expect(theme()).toMatchObject({ colourScheme: "Openware", effects: "Flat" });
});

test("A theme takes back the schemes that were chosen", async () => {
	await session.run(COLOURS, { scheme: "Harbor" });
	await session.run("design.theme", { theme: "Openware" });
	expect(theme()).toMatchObject({ colourScheme: "Openware", colours: { accent1: "#2563EB" } });
});

test("What a broken theme lacks comes from Openware's", async () => {
	await reopen((text) => text.replace(/<a:fontScheme.*<\/a:fmtScheme>/s, ""));
	expect(theme()).toMatchObject({ fonts: { heading: "", body: "" }, effects: "" });
	await session.run(COLOURS, { scheme: "Atlas" });
	expect(theme()).toMatchObject({
		colourScheme: "Atlas",
		fonts: { heading: "Inter", body: "Inter" },
		effects: "Flat",
	});
});

test("Schemes of the user's stay on this device until they are deleted", async () => {
	const { openware } = createFakePlatform({ capabilities: ["session.state", "storage.scratch"] });
	const first = await createSession(openware);
	await first.run(CREATE_COLOURS, { name: " Navy ", colours: { accent1: "#00008a" } });
	await first.run(CREATE_FONTS, { name: "Navy", headingFont: "Roboto Mono", bodyFont: "Lato" });
	await first.run(DELETE, { kind: "fonts", name: "Navy" });
	const later = await createSession(openware);
	await later.run("file.new", { unsaved: "discard" });
	await later.run(COLOURS, { scheme: "Navy" });
	expect(theme(later)).toMatchObject({ colourScheme: "Navy", colours: { accent1: "#00008A" } });
	await expect(later.run(FONTS, { scheme: "Navy" })).rejects.toThrow(
		"There is no font scheme named Navy.",
	);
});

test("A damaged file of schemes gives those that make sense", async () => {
	const { openware, scratch } = createFakePlatform({
		capabilities: ["session.state", "storage.scratch"],
	});
	const keep = (value: unknown) =>
		scratch.set(PATH, new TextEncoder().encode(JSON.stringify(value)).buffer);
	const good = { heading: "Lato", body: "Inter" };
	keep({ colours: [["Bad", { dark1: "red" }], 5], fonts: [["Good", good], ["Worse", null], [7]] });
	const damaged = await createSession(openware);
	await damaged.run(FONTS, { scheme: "Good" });
	expect(theme(damaged).fonts).toEqual(good);
	for (const name of ["Bad", "Worse"]) {
		await expect(damaged.run(DELETE, { kind: "colours", name })).rejects.toThrow(name);
	}
	keep(null);
	await expect((await createSession(openware)).run(FONTS, { scheme: "Good" })).rejects.toThrow();
});

test("The dialogs open with the document's theme and the first free name", async () => {
	await session.run(COLOURS, { scheme: "Harbor" });
	expect(await settingsOf(CREATE_COLOURS)).toMatchObject({
		name: "Custom 1",
		colours: { accent1: "#1D4E89" },
	});
	await session.run(CREATE_COLOURS, { name: "Custom 1" });
	await session.run(CREATE_COLOURS, { name: "Custom 3" });
	expect(await settingsOf(CREATE_COLOURS)).toMatchObject({ name: "Custom 2" });
	expect(await settingsOf(CREATE_FONTS)).toMatchObject({ name: "Custom 1", bodyFont: "Inter" });
});

test("A font of a theme made elsewhere stays unless another is chosen", async () => {
	await reopen((text) => text.replaceAll('typeface="Inter"', 'typeface="Calibri"'));
	expect(await settingsOf(CREATE_FONTS)).toMatchObject({ headingFont: "Calibri" });
	await session.run(CREATE_FONTS, { name: "Mixed", bodyFont: "Lato" });
	expect(theme().fonts).toEqual({ heading: "Calibri", body: "Lato" });
	await expect(session.run(CREATE_FONTS, { headingFont: "Papyrus" })).rejects.toThrow();
});

test("Bad settings are problems and change nothing", async () => {
	const problems: readonly (readonly [string, Record<string, unknown>, string])[] = [
		[COLOURS, { scheme: "toString" }, "There is no colour scheme named toString."],
		[EFFECTS, { scheme: "glow" }, "There is no effect scheme named glow."],
		[CREATE_COLOURS, { name: "  " }, "Enter a name."],
		[CREATE_FONTS, { name: "" }, "Enter a name."],
		[CREATE_COLOURS, { name: "x".repeat(101) }, "at most 100 characters"],
		[CREATE_COLOURS, { name: "Greyscale" }, "Greyscale is a built-in scheme."],
		[CREATE_COLOURS, { colours: { accent7: "#000000" } }, "no theme colour named accent7"],
		[CREATE_COLOURS, { colours: { accent1: "red" } }, "accent1 must be a colour"],
		[DELETE, { kind: "colours", name: "Harbor" }, "There is no custom scheme named Harbor."],
		[DELETE, { kind: "effects", name: "Glow" }, "kind must be one of colours, fonts."],
	];
	for (const [command, args, message] of problems) {
		await expect(session.run(command, args)).rejects.toThrow(message);
	}
	expect(session.state().undo).toEqual([]);
	expect(await settingsOf(CREATE_COLOURS)).toMatchObject({ name: "Custom 1" });
});

test("Viewing changes no scheme", async () => {
	await session.run("tracking.mode", { mode: "Viewing" });
	expect(session.state().disabled).toEqual(expect.arrayContaining([COLOURS, CREATE_FONTS]));
	await session.run(COLOURS, { scheme: "Harbor" });
	expect(theme().colourScheme).toBe("Openware");
});

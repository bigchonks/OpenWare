// @vitest-environment node
// jsdom has a TextEncoder of another realm, whose bytes are no Uint8Array of the tests.

import { createFakePlatform } from "@openware/tool-sdk/testing";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { describedStyle } from "../../model/described-style.ts";
import { currentDocument } from "../../model/document.ts";
import { acceptFormat, setFormatTarget } from "../../model/format-target.ts";
import { relatedChoices } from "../../model/related-choices.ts";
import { styleElements } from "../../model/style-elements.ts";
import { findChild } from "../../model/xml.ts";
import { changedDraft, createStyleForm, newDraft, type TypedStyle } from "./state.ts";

type Session = Awaited<ReturnType<typeof createSession>>;
type Settings = Readonly<Record<string, unknown>>;

const LONG = "x".repeat(100_000);
const HOSTILE = [null, 1, 1e308, Number.NaN, LONG, [], true];

let session: Session;

beforeEach(async () => {
	session = await createSession();
	await session.run("text.type", { text: "One\nTwo" });
});

function paragraphs(of = session) {
	return of.state().body.flatMap((block) => (block.kind === "paragraph" ? [block] : []));
}

/** The style of the document with a name, or undefined for none. */
function held(name: string) {
	return currentDocument().looks.styles.entries.find((style) => style.name === name);
}

/** The value of something that a style of the document sets itself. */
function written(name: string, path: string): string | undefined {
	const id = held(name)?.id;
	const style = styleElements(currentDocument()).find(
		({ attributes }) => attributes["w:styleId"] === id,
	);
	return findChild(style, path)?.attributes["w:val"];
}

async function shown(command: string, settings: Settings = {}): Promise<Settings> {
	const read = await session.run("dialog.settings", { command, settings });
	return { ...(read as Settings) };
}

test("Arguments that a command cannot take are problems and change nothing", async () => {
	await session.run("style.create", { name: "Mine" });
	const before = session.state();
	const settingNames = ["name", "basedOn", "next", "font", "paragraph", "borders", "scope"];
	const switches = ["addToGallery", "autoUpdate"];
	const bad = (name: string) =>
		HOSTILE.filter((value) => {
			if (switches.includes(name)) return value !== true;
			return !(["font", "paragraph", "borders"].includes(name) && Array.isArray(value));
		});
	const settings = [...settingNames, ...switches, "tabs", "numbering"].flatMap((name) =>
		bad(name)
			.filter((value) => !(name === "tabs" && Array.isArray(value)))
			.map((value) => ({ [name]: value })),
	);
	const calls = [
		...settings.map((each) => ["style.create", each] as const),
		...settings.map((each) => ["style.modify", { style: "Mine", settings: each }] as const),
		...HOSTILE.map((type) => ["style.create", { type }] as const),
		...HOSTILE.map((style) => ["style.modify", { style }] as const),
		...HOSTILE.map((style) => ["style.update", { style }] as const),
		...HOSTILE.map((style) => ["style.rename", { style, name: "Other" }] as const),
		...HOSTILE.map((name) => ["style.rename", { style: "Mine", name }] as const),
		...HOSTILE.map((style) => ["style.delete", { style, answer: "delete" }] as const),
		...HOSTILE.map((answer) => ["style.delete", { style: "Mine", answer }] as const),
		...HOSTILE.map((style) => ["style.gallery", { style }] as const),
		["style.gallery", { style: "Mine", on: "yes" }] as const,
		["style.modify", { style: "Mine", settings: { type: "Character" } }] as const,
		["style.modify", { style: "Mine", settings: { font: { size: 1e9 } } }] as const,
		["style.create", { paragraph: { before: -1 } }] as const,
		["style.create", { type: "Character", autoUpdate: true }] as const,
		["style.create", { type: "Character", numbering: "1. 2. 3." }] as const,
		["style.modify", {}] as const,
		["style.rename", { style: "Mine" }] as const,
		["style.delete", {}] as const,
		["style.gallery", {}] as const,
	];
	for (const [id, args] of calls) {
		const call = `${id} ${JSON.stringify(args).slice(0, 60)}`;
		await expect(session.run(id, args), call).rejects.toThrow();
	}
	const { body, undo, selection } = session.state();
	expect({ body, undo, selection }).toEqual({
		...{ body: before.body, undo: before.undo, selection: before.selection },
	});
}, 60_000);

test("A new style is one step of Undo and is based on the paragraph's", async () => {
	await session.run("style.heading", { level: 2 });
	await session.run("paragraph.align-right");
	await session.run("style.create", { name: "Mine, M" });
	expect(held("Mine")).toMatchObject({ basedOn: held("heading 2")?.id ?? held("Heading 2")?.id });
	expect(held("Mine Char")).toMatchObject({ type: "character" });
	expect(paragraphs()[1]).toMatchObject({ style: "Mine", align: "right" });
	await session.run("edit.undo");
	expect(held("Mine")).toBeUndefined();
	expect(paragraphs()[1]).toMatchObject({ style: "Heading 2", align: "right" });
	await session.run("edit.redo");
	await session.run("style.normal");
	await session.run("style.apply", { style: "m" });
	expect(paragraphs()[1]?.style).toBe("Mine");
});

test("A character style goes on the selected text alone", async () => {
	await session.run("text.bold");
	await session.run("text.type", { text: "bold" });
	await session.run("select.all");
	await session.run("style.create", {
		name: "Loud",
		type: "Character",
		font: { colour: "#FF0000" },
	});
	expect(held("Loud")?.type).toBe("character");
	expect(held("Loud Char")).toBeUndefined();
	expect(paragraphs().map(({ style }) => style)).toEqual(["Normal", "Normal"]);
	expect(paragraphs().flatMap(({ runs }) => runs.map(({ colour }) => colour))).toEqual(
		expect.arrayContaining([expect.objectContaining({ hex: "#FF0000" })]),
	);
	await expect(
		session.run("style.modify", { style: "Loud", settings: { next: "Normal" } }),
	).rejects.toThrow("is not a paragraph style");
});

test("A style numbers its paragraphs until it has no list", async () => {
	await session.run("style.create", { name: "Steps", numbering: "1. 2. 3." });
	expect(paragraphs()[1]?.list).toMatchObject({ label: "1." });
	expect(await shown("style.modify", { style: "Steps" })).toMatchObject({
		settings: { numbering: "1. 2. 3." },
	});
	await session.run("style.modify", { style: "Steps", settings: { numbering: "None" } });
	expect(paragraphs()[1]?.list).toBeNull();
	expect(paragraphs()[1]?.indent.left).toBe(0);
});

test("A style that updates automatically takes over formatting of whole paragraphs", async () => {
	await session.run("style.create", { name: "Live", autoUpdate: true });
	await session.run("select.all");
	await session.run("style.apply", { style: "Live" });
	await session.run("text.place", { paragraph: 1, offset: 0 });
	await session.run("paragraph.align-centre");
	expect(paragraphs().map(({ align }) => align)).toEqual(["centre", "centre"]);
	expect(written("Live", "w:pPr/w:jc")).toBe("center");
	await session.run("edit.undo");
	expect(paragraphs().map(({ align }) => align)).toEqual(["left", "left"]);
	await expect(
		session.run("style.modify", { style: "Normal", settings: { autoUpdate: true } }),
	).rejects.toThrow("Normal cannot update automatically.");
});

test("Styles based on a deleted one go on with its base", async () => {
	await session.run("style.create", { name: "Parent", font: { size: 20 } });
	await session.run("style.create", { name: "Child", basedOn: "Parent" });
	await expect(
		session.run("style.modify", { style: "Parent", settings: { basedOn: "Child" } }),
	).rejects.toThrow("A style cannot be based on itself");
	await session.run("style.delete", { style: "Parent", answer: "cancel" });
	expect(held("Parent")).toBeDefined();
	await session.run("style.delete", { style: "Parent", answer: "delete" });
	expect(held("Parent")).toBeUndefined();
	expect(held("Parent Char")).toBeUndefined();
	expect(held("Child")?.basedOn).toBe(held("Normal")?.id);
	expect(paragraphs()[1]?.style).toBe("Child");
});

test("A renamed style keeps its text, and a built-in one its name", async () => {
	await session.run("style.create", { name: "Mine" });
	const id = held("Mine")?.id;
	await session.run("style.rename", { style: "Mine", name: "Yours" });
	expect(held("Yours")?.id).toBe(id);
	expect(held("Yours Char")).toBeDefined();
	expect(paragraphs()[1]?.style).toBe("Yours");
	await session.run("style.rename", { style: "Heading 1", name: "Title line" });
	await session.run("style.apply", { style: "Title line" });
	expect(paragraphs()[1]?.style).toBe("Heading 1");
	await expect(session.run("style.rename", { style: "Yours", name: "title LINE" })).rejects.toThrow(
		"There is already a style named title LINE.",
	);
	await expect(session.run("style.rename", { style: "Yours", name: " , " })).rejects.toThrow(
		"Type a name for the style.",
	);
});

test("The gallery takes a style in and out", async () => {
	await session.run("style.gallery", { style: "Heading 1" });
	expect(held("Heading 1")?.isQuick).toBe(false);
	await session.run("style.gallery", { style: "Heading 1" });
	expect(held("Heading 1")?.isQuick).toBe(true);
	await session.run("style.gallery", { style: "Heading 1", on: true });
	expect(held("Heading 1")?.isQuick).toBe(true);
});

test("New documents get the styles kept for them, and a damaged file none", async () => {
	const own = createFakePlatform({ capabilities: ["storage.scratch"] });
	const first = await createSession(own.openware);
	const settings = { font: { size: 30 }, scope: "New documents" };
	await first.run("style.create", { name: "Kept", ...settings });
	await first.run("style.modify", { style: "Heading 1", settings });
	await first.run("file.new", { unsaved: "discard" });
	await first.run("style.apply", { style: "Kept" });
	expect(held("Kept Char")).toBeDefined();
	expect(written("Kept", "w:rPr/w:sz")).toBe("60");
	expect(written("Heading 1", "w:rPr/w:sz")).toBe("60");
	const [path] = [...own.scratch.keys()];
	for (const text of ["{", "[]", '{"Kept":{"font":5}}', '{"a":null}']) {
		const later = createFakePlatform({ capabilities: ["storage.scratch"] });
		later.scratch.set(path ?? "", new TextEncoder().encode(text).buffer);
		const next = await createSession(later.openware);
		expect(paragraphs(next)).toHaveLength(1);
	}
});

test("The form for a style keeps the draft on what cannot be had and hands on its formatting", async () => {
	await session.run("style.create", { name: "Mine" });
	let typed: TypedStyle = { settings: {} };
	const form = () =>
		createStyleForm(
			(settings) => changedDraft("Mine", settings),
			() => typed,
			(next) => {
				typed = next;
			},
		);
	const accept = async (given: Settings) => {
		setFormatTarget(form().target);
		await acceptFormat(session, {
			...{ command: "format.font", part: "font", typed: given },
			close: () => undefined,
		});
		setFormatTarget(null);
	};
	await accept({ size: 24, smallCaps: true });
	await accept({ size: 26, allCaps: true });
	expect(typed.settings).toEqual({ font: { size: 26, smallCaps: false, allCaps: true } });
	await accept({ size: 1e9 });
	expect(session.state().problem).toMatch("between 1 and 1638");
	form().target.give("tabs", { stops: [{ position: 72 }] });
	form().target.give("borders", { setting: "Box" });
	const { settings, inherited } = changedDraft("Mine", typed.settings);
	expect(describedStyle(settings, inherited)).toBe(
		"26 pt, All caps, Tab stops: 72 pt, Border: Box, Show in the Styles gallery, Based on: Normal",
	);
	form().change({ font: { size: Number.NaN } });
	expect(form().name()).toBe("Mine");
	// None of it is in the document before the dialog is accepted.
	expect(written("Mine", "w:rPr/w:sz")).toBeUndefined();
});

test("A style can be based on none that is based on it, and followed by any of paragraphs", async () => {
	await session.run("style.create", { name: "Parent" });
	await session.run("style.create", { name: "Child", basedOn: "Parent" });
	const parent = relatedChoices(currentDocument(), held("Parent")?.id ?? "");
	expect(parent.bases[0]).toBe("(no style)");
	expect(parent.bases).toContain("Normal");
	expect(parent.bases).not.toContain("Child");
	expect(parent.bases).not.toContain("Parent");
	expect(parent.next).toEqual(expect.arrayContaining(["Parent", "Child", "Heading 1"]));
	const { document, id } = newDraft({ type: "Character" });
	const text = relatedChoices(document, id);
	expect(text.next).toEqual([]);
	expect(text.bases).toContain("Strong");
	expect(text.bases).not.toContain("Child Char");
});

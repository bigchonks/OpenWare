import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { currentDocument } from "../../model/document.ts";
import { numberingActions } from "./state.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

let session: Session;

beforeEach(async () => {
	session = await createSession();
	await session.run("text.type", { text: "One\nTwo\nThree" });
});

function paragraphs() {
	return session.state().body.flatMap((block) => (block.kind === "paragraph" ? [block] : []));
}

function labels() {
	return paragraphs().map(({ list }) => list?.label ?? null);
}

function lists() {
	const { body, looks } = currentDocument();
	return body.paragraphs.map((block) => looks.paragraph(block).list?.list);
}

/** The items of the Numbering menu's group of that name. */
function itemsOf(group: string) {
	const items = numberingActions(session, session.state()).menu.submenu;
	return items.find(({ label }) => label === group)?.group ?? [];
}

test("Numbering numbers the paragraphs, and takes the numbers away again", async () => {
	await session.run("select.all");
	await session.run("paragraph.numbering");
	expect(labels()).toEqual(["1.", "2.", "3."]);
	expect(session.state().pressed).toContain("Numbering");
	expect(session.state().pressed).not.toContain("Bullets");
	await session.run("paragraph.numbering");
	expect(labels()).toEqual([null, null, null]);
	expect(paragraphs()[0]?.style).toBe("Normal");
	expect(session.state().undo.slice(0, 2)).toEqual(["Numbering", "Numbering"]);
});

test("The button gives the numbers chosen last, and numbers replace bullets", async () => {
	await session.run("text.place", { paragraph: 1 });
	await session.run("paragraph.numbering", { style: "a) b) c)" });
	await session.run("text.place", { paragraph: 3 });
	await session.run("paragraph.bullets");
	await session.run("paragraph.numbering");
	expect(labels()).toEqual(["a)", null, "a)"]);
	expect(session.state().pressed).not.toContain("Bullets");
});

test("A format takes the number of the level it is given at", async () => {
	await session.run("select.all");
	await session.run("paragraph.numbering");
	await session.run("text.select", { paragraph: 2, to: 3 });
	await session.run("paragraph.increase-indent");
	expect(labels()).toEqual(["1.", "a.", "b."]);
	await session.run("text.place", { paragraph: 2 });
	await session.run("paragraph.numbering", { style: "I. II. III." });
	expect(labels()).toEqual(["1.", "I.", "II."]);
	await session.run("list.define-number", { format: "(%1)" });
	expect(labels()).toEqual(["1.", "(1)", "(2)"]);
});

test("Define New Number Format changes the list that the selected items are in", async () => {
	await session.run("select.all");
	await session.run("paragraph.numbering");
	const before = lists();
	await session.run("text.select", { paragraph: 2, to: 2 });
	await session.run("list.define-number", { numberStyle: "First, Second, Third…", format: "%1" });
	expect(labels()).toEqual(["First", "Second", "Third"]);
	expect(lists()).toEqual(before);
});

test("A format defined with a font of its own is offered and given again", async () => {
	await session.run("text.place", { paragraph: 1 });
	const font = { font: "Lato", size: 20, colour: "Accent 2", bold: true, italic: true };
	await session.run("list.define-number", { font, alignment: "Centred" });
	const labelLook = (at: number) => {
		const { looks, body } = currentDocument();
		const block = body.paragraphs[at];
		return block && looks.paragraph(block).label;
	};
	expect(labelLook(0)).toMatchObject({ font: "Lato", size: 20, bold: true, italic: true });
	expect(paragraphs()[0]?.runs[0]).toMatchObject({ size: 12, bold: false });
	expect(itemsOf("Document Number Formats")).toMatchObject([
		{ label: "Format 1. 2. 3.", checked: true },
	]);
	expect(itemsOf("Numbering Library").some(({ checked }) => checked)).toBe(false);
	await session.run("text.place", { paragraph: 3 });
	await session.run("paragraph.numbering");
	expect(labelLook(2)).toMatchObject({ font: "Lato", size: 20 });
	expect(labels()).toEqual(["1.", null, "1."]);
});

test("Padded numbers are saved as Word saves them, and read again", async () => {
	await session.run("select.all");
	await session.run("list.define-number", { numberStyle: "001, 002, 003…" });
	expect(labels()).toEqual(["001.", "002.", "003."]);
	const saved = await session.save();
	session = await createSession();
	await session.open([saved]);
	expect(labels()).toEqual(["001.", "002.", "003."]);
});

test("What is no number format is a problem and changes nothing", async () => {
	const { undo } = session.state();
	const cases: [string, Record<string, unknown>, string][] = [
		["paragraph.numbering", { style: "Step %1:" }, "style must be one of"],
		["paragraph.numbering", { style: 1 }, "style must be text"],
		["list.define-number", { numberStyle: "1" }, "numberStyle must be one of"],
		["list.define-number", { format: "Step" }, "The number format must hold %1 once"],
		["list.define-number", { format: "%1.%2" }, "The number format must hold %1 once"],
		["list.define-number", { format: `%1${"a".repeat(1e5)}` }, "The number format must hold"],
		["list.define-number", { format: 1 }, "format must be text"],
		["list.define-number", { alignment: "Middle" }, "alignment must be one of"],
		["list.define-number", { font: 3 }, "font must be an object."],
		["list.define-number", { font: { font: "" } }, "Type the name of a font."],
		["list.define-number", { font: { size: 1e9 } }, "The number must be between"],
	];
	for (const [command, args, message] of cases) {
		await expect(session.run(command, args)).rejects.toThrow(message);
	}
	expect(labels()).toEqual([null, null, null]);
	expect(session.state().undo).toEqual(undo);
});

import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { currentDocument } from "../../model/document.ts";
import { bulletActions, startBulletChoices } from "./state.ts";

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

/** The list each paragraph is in, by the id the file gives it. */
function lists() {
	const { body, looks } = currentDocument();
	return body.paragraphs.map((block) => looks.paragraph(block).list?.list);
}

function select(paragraph: number, to = paragraph) {
	return session.run("text.select", { paragraph, to });
}

function place(paragraph: number) {
	return session.run("text.place", { paragraph });
}

/** The head of a PNG picture of a size, and its end: all that Press reads of one. */
function png(width: number, height: number): Uint8Array {
	const bytes = new Uint8Array(45);
	bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
	const view = new DataView(bytes.buffer);
	view.setUint32(16, width);
	view.setUint32(20, height);
	bytes.set([0x49, 0x45, 0x4e, 0x44], 37);
	return bytes;
}

test("Bullets gives a paragraph a bullet, and takes it away again", async () => {
	await place(1);
	await session.run("paragraph.bullets");
	expect(paragraphs()[0]).toMatchObject({
		style: "List Paragraph",
		list: { label: "•", level: 1 },
		indent: { left: 36, firstLine: -18 },
	});
	expect(session.state().pressed).toContain("Bullets");
	await session.run("paragraph.bullets");
	expect(paragraphs()[0]).toMatchObject({ style: "Normal", list: null, indent: { left: 0 } });
	expect(session.state().pressed).not.toContain("Bullets");
	expect(session.state().undo.slice(0, 2)).toEqual(["Bullets", "Bullets"]);
});

test("The button gives the bullet chosen last", async () => {
	await place(1);
	await session.run("paragraph.bullets", { style: "Tick Bullets" });
	await place(3);
	await session.run("paragraph.bullets");
	expect(labels()).toEqual(["✓", null, "✓"]);
	startBulletChoices();
	await place(2);
	await session.run("paragraph.bullets");
	expect(labels()).toEqual(["✓", "•", "✓"]);
});

test("A paragraph joins the list beside it that has the same bullet", async () => {
	await place(1);
	await session.run("paragraph.bullets", { style: "Star Bullets" });
	await place(2);
	await session.run("paragraph.bullets", { style: "Star Bullets" });
	await place(3);
	await session.run("paragraph.bullets", { style: "Arrow Bullets" });
	const [one, two, three] = lists();
	expect(two).toBe(one);
	expect(three).not.toBe(one);
});

test("With only the cursor in a list all its items at that level change, and with text selected those alone", async () => {
	await session.run("select.all");
	await session.run("paragraph.bullets");
	await select(3);
	await session.run("paragraph.increase-indent");
	const before = lists();
	await place(1);
	await session.run("paragraph.bullets", { style: "Star Bullets" });
	expect(labels()).toEqual(["❖", "❖", "o"]);
	expect(lists()).toEqual(before);
	await select(2);
	await session.run("paragraph.bullets", { style: "Tick Bullets" });
	expect(labels()).toEqual(["❖", "✓", "o"]);
	await place(1);
	await session.run("paragraph.bullets", { style: "None" });
	expect(labels()).toEqual([null, "✓", "o"]);
});

test("Enter in an empty item moves it a level out, and ends the list on the first", async () => {
	await place(3);
	await session.run("paragraph.bullets");
	await session.run("paragraph.increase-indent");
	await session.run("text.place", { paragraph: 3, offset: 5 });
	await session.run("text.type", { text: "\n" });
	expect(paragraphs()[3]?.list).toEqual({ label: "o", level: 2 });
	await session.run("text.type", { text: "\n" });
	expect(paragraphs()[3]?.list).toEqual({ label: "•", level: 1 });
	await session.run("text.type", { text: "\n" });
	expect(paragraphs()[3]).toMatchObject({ list: null, style: "Normal" });
	expect(paragraphs()).toHaveLength(4);
});

test("Define New Bullet makes a bullet that the library then offers", async () => {
	await place(1);
	const format = { colour: "Accent 2", size: 20, bold: true };
	await session.run("list.define-bullet", { character: "→", format, alignment: "Centred" });
	const { looks, body } = currentDocument();
	const [first] = body.paragraphs;
	const data = first && looks.paragraph(first);
	expect(data?.label).toMatchObject({ size: 20, bold: true, colour: { theme: "Accent 2" } });
	expect(data?.list && looks.lists.levelAt(data.list)?.align).toBe("center");
	expect(paragraphs()[0]?.runs[0]).toMatchObject({ size: 12, bold: false });
	const names = () =>
		bulletActions(session, session.state()).menu.submenu.flatMap(({ label, group }) =>
			label === "Document Bullets" ? (group ?? []).map((each) => each.label) : [],
		);
	expect(names()).toEqual(["Bullet →"]);
	await place(3);
	await session.run("paragraph.bullets", { style: "→" });
	expect(labels()).toEqual(["→", null, "→"]);
	expect(names()).toEqual(["Bullet →"]);
});

test("A picture is a bullet as high as the text", async () => {
	await place(1);
	await session.run("list.define-bullet", { files: [{ name: "a.png", bytes: png(40, 20) }] });
	expect(labels()).toEqual(["\uFFFC", null, null]);
	const { looks, body } = currentDocument();
	const [first] = body.paragraphs;
	const list = first && looks.paragraph(first).list;
	expect(list && looks.lists.levelAt(list)?.picture).toMatchObject({
		image: expect.stringMatching(/^word\/media\/image\d+\.png$/),
		ratio: 2,
	});
	await place(2);
	await session.run("paragraph.bullets");
	expect(labels()).toEqual(["\uFFFC", "\uFFFC", null]);
	expect(lists()[1]).toBe(lists()[0]);
});

test("A picture far wider or higher than usual is a bullet of a bounded width", async () => {
	const most = 2 ** 32 - 1;
	const ratios = [];
	for (const bytes of [png(most, 1), png(1, most)]) {
		await session.run("list.define-bullet", { files: [{ name: "a.png", bytes }] });
		const { looks, body } = currentDocument();
		const last = body.paragraphs.at(-1);
		const list = last && looks.paragraph(last).list;
		ratios.push(list && looks.lists.levelAt(list)?.picture?.ratio);
	}
	expect(ratios).toEqual([expect.closeTo(20), expect.closeTo(0.05)]);
});

test("The dialog shows the paragraphs' bullet and what is typed into it", async () => {
	const show = (settings = {}) =>
		session.run("dialog.settings", { command: "list.define-bullet", settings });
	expect(await show()).toMatchObject({ character: "•", alignment: "Left" });
	await session.run("paragraph.bullets", { style: "Tick Bullets" });
	expect(await show({ alignment: "Right" })).toMatchObject({ character: "✓", alignment: "Right" });
});

test("What is no bullet is a problem and changes nothing", async () => {
	const { undo } = session.state();
	const cases: [string, Record<string, unknown>, string][] = [
		["paragraph.bullets", { style: "→" }, "style must be one of"],
		["paragraph.bullets", { style: 1 }, "style must be text"],
		["list.define-bullet", { character: "ab" }, "character must be one character."],
		["list.define-bullet", { character: "\n" }, "character must be one character."],
		["list.define-bullet", { font: "" }, "Type the name of a font."],
		["list.define-bullet", { format: 3 }, "format must be an object."],
		["list.define-bullet", { format: { size: 1e9 } }, "The number must be between"],
		["list.define-bullet", { format: { colour: "None" } }, "There is no colour None."],
		["list.define-bullet", { files: null }, "files must be a list of files."],
		[
			"list.define-bullet",
			{ files: [{ name: "a.png", bytes: new Uint8Array(3) }] },
			"Press cannot open a.png. It is not a picture or is damaged.",
		],
	];
	for (const [command, args, message] of cases) {
		await expect(session.run(command, args)).rejects.toThrow(message);
	}
	expect(labels()).toEqual([null, null, null]);
	expect(session.state().undo).toEqual(undo);
});

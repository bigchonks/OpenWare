import { expect, test } from "vitest";
import {
	dialogSettings,
	expectNear,
	expectSettings,
	find,
	makeLine,
	newDocument,
	openFile,
	openFixture,
	type Press,
	paragraphAt,
	paragraphsIn,
	place,
	problemAfter,
	random,
	saveDocx,
	styleNamed,
	stylesIn,
	TOLERANCE,
	textAt,
	textsIn,
	word,
} from "./support.ts";
import { finish, makeRecipients } from "./support-mailings.ts";

const DL = "DL (110 x 220 mm)";

/** Expects page `number` to be `width` x `height` pt. */
function expectPage(tool: Press, number: number, width: number, height: number): void {
	const page = tool.state().pages[number - 1];
	expectNear(page?.width, width, TOLERANCE.length, `the width of page ${number}`);
	expectNear(page?.height, height, TOLERANCE.length, `the height of page ${number}`);
}

test("press.envelopes.add", async () => {
	const values = random("press.envelopes.add");
	const line = makeLine(values);
	const delivery = [`${word(values)} ${word(values)}`, `${word(values)} Ltd`, word(values)];
	const sender = [`${word(values)} Ltd`, word(values)];
	const tool = await openFile(line.file);
	await tool.run("mail.envelope", {
		delivery: delivery.join("\n"),
		returnAddress: sender.join("\n"),
	});
	expect(tool.state().document.sections).toHaveLength(2);
	expect(tool.state().pages).toHaveLength(2);
	expectPage(tool, 1, 623.6, 311.8);
	expectPage(tool, 2, 595.3, 841.9);
	expect(textsIn(tool)).toEqual([...sender, ...delivery, line.paragraph(1).text]);
	expect(stylesIn(tool).slice(0, 5)).toEqual([
		...sender.map(() => "Envelope Return"),
		...delivery.map(() => "Envelope Address"),
	]);
	expect(paragraphsIn(tool).map((paragraph) => paragraph.page)).toEqual([1, 1, 1, 1, 1, 2]);
});

test("press.envelopes.change", async () => {
	const values = random("press.envelopes.change");
	const line = makeLine(values);
	const delivery = `${word(values)} ${word(values)}`;
	const tool = await openFile(line.file);
	await tool.run("mail.envelope", {
		delivery: `${word(values)} ${word(values)}`,
		returnAddress: `${word(values)} Ltd`,
		size: DL,
	});
	await tool.run("mail.envelope", { delivery, omit: true, size: "C5 (162 x 229 mm)" });
	expect(tool.state().document.sections).toHaveLength(2);
	expectPage(tool, 1, 649.1, 459.2);
	expect(textsIn(tool)).toEqual([delivery, line.paragraph(1).text]);
	expect(paragraphAt(tool, 1)).toMatchObject({ style: "Envelope Address", page: 1 });
	expect(paragraphAt(tool, 2).page).toBe(2);
});

test("press.envelopes.problems", async () => {
	const tool = await openFixture("shapes.docx");
	expect(await problemAfter(tool, () => tool.run("mail.envelope", { delivery: "" }))).toBe(
		"Type a delivery address.",
	);
	expect(tool.state().document.sections).toHaveLength(1);
	expect(textsIn(tool)).toEqual(["Shapes"]);
	expect(tool.state().disabled).not.toContain("mail.envelope");
	await place(tool, 1, 0, { object: "Text Box 3" });
	expect(tool.state().disabled).toContain("mail.envelope");
});

test("press.envelopes.saved", async () => {
	const values = random("press.envelopes.saved");
	const delivery = `${word(values)} ${word(values)}`;
	const tool = await openFile(makeLine(values).file);
	await tool.run("mail.envelope", { delivery, size: DL });
	const docx = await saveDocx(tool);
	const [envelope] = docx.sections;
	expectNear(envelope?.width, 623.6, TOLERANCE.length, "w:pgSz's w:w");
	expectNear(envelope?.height, 311.8, TOLERANCE.length, "w:pgSz's w:h");
	expect(envelope?.orientation).toBe("landscape");
	expect(textAt(docx, 1)).toBe(delivery);
	expect(paragraphAt(docx, 1).style).toBe("Envelope Address");
	expect(find(styleNamed(docx, "Envelope Address").xml, "w:pPr/w:framePr")).toBeDefined();
});

test("press.envelopes.merge", async () => {
	const list = makeRecipients(random("press.envelopes.merge"));
	const tool = await newDocument();
	await tool.run("mail.start", { type: "Envelopes", size: DL });
	await tool.run("mail.select-recipients", { files: [list.file] });
	const { cursor } = tool.state().selection;
	expect(cursor).toMatchObject({ in: null, offset: 0 });
	const address = paragraphAt(tool, cursor?.paragraph ?? 0);
	expect(address.style).toBe("Envelope Address");
	expect(address.runs.map((run) => run.text).join("")).toBe("");
	await tool.run("mail.address-block");
	expect((await finish(tool)).name).toBe("Envelopes1");
	expect(tool.state().document.name).toBe("Envelopes1");
	expect(tool.state().document.sections).toHaveLength(3);
	expect(tool.state().pages).toHaveLength(3);
	for (const page of [1, 2, 3]) expectPage(tool, page, 623.6, 311.8);
	const blocks = list.people.map(({ first, last, company, city }) =>
		[`${first} ${last}`, company, city].filter((part) => part !== "").join("\v"),
	);
	expect(textsIn(tool).filter((text) => text !== "")).toEqual(blocks);
});

test("press.envelopes.settings", async () => {
	const tool = await openFixture("fox.docx");
	await expectSettings(tool, "press.envelopes");
	expect(await dialogSettings(tool, "mail.envelope")).toMatchObject({ omit: false, size: DL });
});

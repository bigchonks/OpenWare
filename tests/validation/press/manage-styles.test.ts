import { expect, test } from "vitest";
import { unzip, zip } from "../../harness/office/binary.ts";
import {
	dialogSettings,
	expectNear,
	expectSettings,
	find,
	fixture,
	isOn,
	makeDocument,
	makeLine,
	newDocument,
	numberAt,
	openFile,
	openFixture,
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
	word,
	writeDocx,
} from "./support.ts";
import { defaultsOf, randomHex, sizesAt, withParagraphs } from "./support-styles.ts";

const STYLES = "word/styles.xml";

/** A document whose Heading 1 has a colour of its own and which has a style based on Quote. */
function otherDocument(name: string, colour: string, extra: string): Uint8Array {
	const style = `<w:style w:type="paragraph" w:customStyle="1" w:styleId="${extra}"><w:name w:val="${extra}"/><w:basedOn w:val="Quote"/><w:pPr><w:jc w:val="right"/></w:pPr></w:style>`;
	const files = unzip(writeDocx({ blocks: [name], styles: [style] }));
	const written = new TextDecoder().decode(files.get(STYLES));
	const coloured = written.replace(
		/(<w:style [^>]*w:styleId="Heading1">.*?)<w:color [^>]*\/>/,
		`$1<w:color w:val="${colour.slice(1)}"/>`,
	);
	return zip([...files].map(([path, bytes]) => [path, path === STYLES ? coloured : bytes]));
}

test("press.manage-styles.recommend", async () => {
	const values = random("press.manage-styles.recommend");
	const hidden = values.pick(["Book Title", "Strong", "Emphasis", "Subtitle"]);
	const tool = await openFixture("fox.docx");
	await tool.run("style.pane", { on: true });
	await tool.run("style.manage", {
		recommend: [
			{ style: hidden, show: "hide" },
			{ style: "Quote", value: 1 },
		],
	});
	const listed = tool.state().stylesPane ?? [];
	expect(listed.slice(0, 4)).toEqual(["Clear All", "Normal", "Quote", "No Spacing"]);
	expect(listed).not.toContain(hidden);
	expect(listed).toContain("Title");
	const docx = await saveDocx(tool);
	expect(numberAt(find(styleNamed(docx, "Quote").xml, "w:uiPriority"), "w:val")).toBe(0);
	expect(isOn(find(styleNamed(docx, hidden).xml, "w:semiHidden"))).toBe(true);
});

test("press.manage-styles.restrict", async () => {
	const report = makeDocument(random("press.manage-styles.restrict"));
	const tool = await openFile(report.file);
	await place(tool, 3);
	await tool.run("style.manage", { restrict: ["Quote"], limitFormatting: true });
	expect(await problemAfter(tool, () => tool.run("style.apply", { style: "Quote" }))).toBe(
		"The style Quote is not allowed in this document.",
	);
	expect(paragraphAt(tool, 3).style).toBe("Normal");
	await tool.run("style.apply", { style: "Heading 2" });
	expect(paragraphAt(tool, 3).style).toBe("Heading 2");
	expect(tool.state().disabled).toEqual(
		expect.arrayContaining(["text.bold", "paragraph.align-centre"]),
	);
});

test("press.manage-styles.defaults", async () => {
	const values = random("press.manage-styles.defaults");
	const report = makeDocument(values);
	const [size, after] = [values.pick([9, 10, 11, 13, 14]), values.int(1, 7)];
	const tool = await openFile(report.file);
	await tool.run("style.set-defaults", { size, after, lineSpacing: "Double" });
	const [body, heading] = [paragraphAt(tool, 3), paragraphAt(tool, 2)];
	expect(sizesAt(tool, 3)).toEqual([size]);
	expect(sizesAt(tool, 2)).toEqual([20]);
	expectNear(body.spacing.after, after, TOLERANCE.length, "the space after");
	expectNear(heading.spacing.after, 4, TOLERANCE.length, "the heading's space after");
	for (const { spacing } of [body, heading]) {
		expect(spacing.line.rule).toBe("multiple");
		expectNear(spacing.line.value, 2, TOLERANCE.lines, "the line spacing");
	}
	const docx = await saveDocx(tool);
	expect(defaultsOf(docx)).toMatchObject({ size: size * 2, after: after * 20, line: 480 });
	for (const paragraph of paragraphsIn(docx)) {
		const set = [...paragraph.own, ...paragraph.runs.flatMap((run) => run.own)];
		for (const name of ["w:spacing", "w:sz", "w:ind", "w:jc"]) {
			expect(set, `what ${paragraph.text} sets itself`).not.toContain(name);
		}
	}
});

test("press.manage-styles.import", async () => {
	const values = random("press.manage-styles.import");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const [name, extra] = [word(values), word(values)];
	const colour = randomHex(values);
	const files = [{ name: `${name}.docx`, bytes: otherDocument(name, colour, extra) }];
	const styles = ["Heading 1", extra];
	const tool = await openFile(withParagraphs(line, { 1: { text, style: "Heading 1" } }));
	await expect(tool.run("style.import", { files, styles })).rejects.toThrow(
		"Do you want to overwrite the existing style Heading 1?",
	);
	expect(paragraphAt(tool, 1).runs[0]?.colour.theme).toBe("Accent 1, Darker 25%");
	const copied = await tool.run("style.import", { files, styles, overwrite: "yes" });
	expect(copied).toEqual(expect.arrayContaining(styles));
	expect(stylesIn(tool)).toEqual(["Heading 1"]);
	expect(textAt(tool, 1)).toBe(text);
	for (const run of paragraphAt(tool, 1).runs) expect(run.colour.hex).toBe(colour);
	expect(styleNamed(await saveDocx(tool), extra)).toMatchObject({
		basedOn: "Quote",
		align: "right",
	});
});

test("press.manage-styles.problem", async () => {
	const values = random("press.manage-styles.problem");
	const report = makeDocument(values);
	const name = word(values);
	const tool = await openFixture("fox.docx");
	const styles = async () => (await saveDocx(tool)).styles.map((style) => style.xml);
	const before = await styles();
	expect(
		await problemAfter(tool, () =>
			tool.run("style.import", { files: [report.file], styles: [name] }),
		),
	).toBe(`There is no style named ${name}.`);
	expect(
		await problemAfter(tool, () =>
			tool.run("style.import", { files: [fixture("broken.docx")], styles: "all" }),
		),
	).toBe("Press cannot open broken.docx. It is not a document or is damaged.");
	expect(await styles()).toEqual(before);
});

test("press.manage-styles.settings", async () => {
	const tool = await newDocument();
	await expectSettings(tool, "press.manage-styles");
	expect(await dialogSettings(tool, "style.set-defaults")).toMatchObject({
		font: "+Body",
		size: 12,
		before: 0,
		after: 8,
		lineSpacing: "Multiple",
		at: 1.16,
	});
});

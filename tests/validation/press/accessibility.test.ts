import { expect, test } from "vitest";
import type { PressAccessibilityIssue } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	type BlockSpec,
	descendants,
	find,
	isOn,
	makeDocument,
	makeShapes,
	objectNamed,
	openFile,
	openFixture,
	type Press,
	paragraphAt,
	place,
	random,
	saveDocx,
	selectText,
	tableAt,
	word,
	writeDocx,
} from "./support.ts";
import { realLine } from "./support-review.ts";

const check = async (tool: Press): Promise<readonly PressAccessibilityIssue[]> =>
	(await tool.run("review.check-accessibility")) as readonly PressAccessibilityIssue[];

/** The items a kind of issue lists now, in alphabetical order. */
const itemsOf = (tool: Press, kind: string): string[] =>
	tool
		.state()
		.accessibility.filter((issue) => issue.kind === kind)
		.map((issue) => issue.item)
		.sort();

/** Runs an action of the issue of a kind about an item. */
async function fix(tool: Press, kind: string, item: string, action: string): Promise<void> {
	const issue = tool.state().accessibility.find((each) => each.kind === kind && each.item === item);
	if (issue === undefined) throw new Error(`The check lists no ${kind} for ${item}`);
	await tool.run("review.fix-issue", { issue: issue.number, fix: action });
}

test("press.accessibility.table", async () => {
	const values = random("press.accessibility.table");
	const row = () => [word(values), word(values)];
	const missing = values.int(1, 2);
	const table = (number: number): BlockSpec => ({
		rows: [row(), row(), row()],
		repeatHeader: number !== missing,
	});
	const blocks = [word(values), table(1), word(values), table(2), word(values)];
	const tool = await openFile({ name: "tables.docx", bytes: writeDocx({ blocks }) });
	const issues = await check(tool);
	expect(issues).toHaveLength(1);
	const [kind, item] = ["Missing table header", `Table ${missing}`];
	expect(issues[0]).toMatchObject({ number: 1, level: "Error", kind, item });
	await fix(tool, kind, item, "Use First Row as Header");
	expect(tool.state().accessibility).toEqual([]);
	const first = tableAt(await saveDocx(tool), missing).rows[0];
	expect(first && isOn(find(first.xml, "w:trPr/w:tblHeader"))).toBe(true);
});

test("press.accessibility.pictures", async () => {
	const tool = await openFixture("picture.docx");
	const issues = await check(tool);
	expect(issues).toHaveLength(1);
	const [kind, item] = ["Missing alternative text", "Picture 1"];
	expect(issues[0]).toMatchObject({ level: "Error", kind, item });
	await fix(tool, kind, item, "Mark as decorative");
	expect(tool.state().accessibility).toEqual([]);
	const { xml } = objectNamed(await saveDocx(tool), "Picture 1");
	const marks = descendants(xml, "adec:decorative").map((mark) => mark.attributes.val);
	expect(marks.length).toBeGreaterThan(0);
	expect(["1", "true"]).toContain(marks[0]);
});

test("press.accessibility.floating", async () => {
	const tool = await openFile(makeShapes(random("press.accessibility.floating")).file);
	await check(tool);
	const floating = "Image or object not inline";
	expect(itemsOf(tool, "Missing alternative text")).toEqual(["Oval 2", "Rectangle 1"]);
	expect(itemsOf(tool, floating)).toEqual(["Oval 2", "Rectangle 1", "Text Box 3"]);
	await fix(tool, floating, "Rectangle 1", "Place in line with text");
	expect(itemsOf(tool, floating)).toEqual(["Oval 2", "Text Box 3"]);
	expect(objectNamed(tool, "Rectangle 1").wrapping).toBe("in-line");
});

test("press.accessibility.headings", async () => {
	const report = makeDocument(random("press.accessibility.headings"));
	const tool = await openFile(report.file);
	await place(tool, 4);
	await tool.run("style.heading", { level: 3 });
	const [kind, item] = ["Heading levels skipped", report.paragraph(4).text];
	const tips = (await check(tool)).filter((issue) => issue.kind === kind);
	expect(tips).toHaveLength(1);
	expect(tips[0]).toMatchObject({ level: "Tip", item });
	await fix(tool, kind, item, "Use Heading 2");
	expect(paragraphAt(tool, 4).style).toBe("Heading 2");
	expect(itemsOf(tool, kind)).toEqual([]);
});

test("press.accessibility.contrast", async () => {
	const values = random("press.accessibility.contrast");
	const line = realLine(values);
	const item = values.pick([line.quick, line.fox, line.lazy]);
	const tool = await openFile(line.file);
	await selectText(tool, 1, item);
	await tool.run("text.font-colour", {
		colour: values.pick(["#FFFF00", "#FFD966", "#C6E0B4", "#BDD7EE"]),
	});
	await check(tool);
	expect(tool.state().accessibility).toHaveLength(1);
	expect(tool.state().accessibility[0]).toMatchObject({
		...{ level: "Warning", kind: "Hard-to-read text contrast", item },
	});
	await selectText(tool, 1, item);
	await tool.run("text.font-colour", { colour: "Automatic" });
	expect(tool.state().accessibility).toEqual([]);
});

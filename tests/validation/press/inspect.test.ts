import { expect, test } from "vitest";
import {
	dialogSettings,
	expectSettings,
	makeLine,
	openFile,
	paragraphAt,
	random,
	saveDocx,
	textAt,
	textsIn,
} from "./support.ts";
import { boldIn, inspect, makeExtra, makeReview, partsHolding } from "./support-files.ts";

test("press.inspect.find", async () => {
	const extra = makeExtra(random("press.inspect.find"));
	const tool = await openFile(extra.file);
	const { properties, ink, ...found } = await inspect(tool);
	expect(properties, "the document properties found").toBeGreaterThan(0);
	expect(ink, "ink, which is not checked").toBeUndefined();
	expect(found).toEqual({
		...{ comments: extra.commented.length, customXml: 1, headers: 1 },
		hiddenText: extra.hidden.length,
		...{ addIns: 0, embedded: 0, macros: 0, collapsed: 0, invisible: 0 },
	});
});

test("press.inspect.text", async () => {
	const extra = makeExtra(random("press.inspect.text"));
	const tool = await openFile(extra.file);
	await inspect(tool);
	await tool.run("file.inspect-remove", { kind: "hiddenText" });
	await tool.run("file.inspect-remove", { kind: "headers" });
	expect(textAt(tool, 1)).toBe(extra.visible);
	const docx = await saveDocx(tool);
	expect(textsIn(docx)).toEqual([extra.visible]);
	const headers = docx.texts.filter((text) => text.in !== null && "header" in text.in);
	const texts = headers.flatMap((header) => textsIn(docx, header.in));
	expect(texts.join(""), "the text of the headers").toBe("");
	for (const hidden of extra.hidden) expect(partsHolding(docx, hidden), hidden).toEqual([]);
});

test("press.inspect.personal", async () => {
	const extra = makeExtra(random("press.inspect.personal"));
	const tool = await openFile(extra.file);
	await inspect(tool);
	await tool.run("file.inspect-remove", { kind: "properties" });
	await tool.run("file.inspect-remove", { kind: "customXml" });
	const shown = await dialogSettings(tool, "file.properties");
	expect([shown.title, shown.author]).toEqual(["", ""]);
	const docx = await saveDocx(tool);
	expect(docx.properties["dc:title"] ?? "").toBe("");
	expect(docx.comments.map(({ author, on }) => ({ author, on }))).toEqual(
		extra.commented.map((on) => ({ author: "Author", on })),
	);
	expect(docx.paths.filter((path) => path.startsWith("customXml/"))).toEqual([]);
	expect(partsHolding(docx, extra.author), "the parts that name the author").toEqual([]);
});

test("press.inspect.revisions", async () => {
	const review = makeReview(random("press.inspect.revisions"));
	const tool = await openFile(review.file);
	expect((await inspect(tool)).comments).toBe(6);
	await tool.run("file.inspect-remove", { kind: "comments" });
	expect((await inspect(tool)).comments).toBe(0);
	expect(textsIn(tool)).toEqual([review.accepted]);
	expect(boldIn(paragraphAt(tool, 1))).toBe(review.bold);
	const docx = await saveDocx(tool);
	expect([docx.comments, docx.changes]).toEqual([[], []]);
});

test("press.inspect.settings", async () => {
	const tool = await openFile(makeLine(random("press.inspect.settings")).file);
	await expectSettings(tool, "press.inspect");
	expect(await dialogSettings(tool, "file.inspect")).toMatchObject({
		hiddenText: true,
		ink: false,
	});
});

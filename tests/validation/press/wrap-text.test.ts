import { expect, test } from "vitest";
import {
	descendants,
	expectFrame,
	find,
	makeDocument,
	makeLine,
	objectNamed,
	openFile,
	openFixture,
	type Press,
	place,
	random,
	saveDocx,
	selectObjects,
	textAt,
} from "./support.ts";
import {
	arranged,
	drawFrame,
	expectAxis,
	expectDialog,
	expectDisabled,
	expectDistances,
	flagged,
	pictured,
} from "./support-arrange.ts";

test("press.wrap-text.square", async () => {
	const made = pictured(random("press.wrap-text.square"));
	const { width, height } = made;
	const tool = await openFile(made.file);
	await selectObjects(tool, "Picture 1");
	await tool.run("arrange.wrap", { style: "square" });
	const picture = objectNamed(tool, "Picture 1");
	expect(picture.wrapping).toBe("square");
	expect(picture.anchor).toEqual({ in: null, paragraph: 2, offset: null });
	expectFrame(picture, { width, height });
	expect(textAt(tool, 2)).toBe("");
	const docx = await saveDocx(tool);
	expect(descendants(docx.document, "wp:inline")).toEqual([]);
	const saved = objectNamed(docx, "Picture 1");
	expect(saved.xml.name).toBe("wp:anchor");
	expect(find(saved.xml, "wp:wrapSquare")?.attributes.wrapText).toBe("bothSides");
	expectDistances(saved, { T: 0, B: 0, L: 9, R: 9 });
	expectAxis(saved, "H", { from: "column", offset: 0 });
	expectAxis(saved, "V", { from: "paragraph", offset: 0 });
});

test("press.wrap-text.in-line", async () => {
	const drawing = arranged(random("press.wrap-text.in-line"));
	const { width, height } = drawing.frame("Rectangle 1");
	const tool = await openFile(drawing.file);
	await selectObjects(tool, "Rectangle 1");
	await tool.run("arrange.wrap", { style: "in-line" });
	expect(textAt(tool, 1)).toBe(`\uFFFC${drawing.text}`);
	expect(objectNamed(tool, "Rectangle 1").wrapping).toBe("in-line");
	expectDisabled(tool, "arrange.move-with-text", "arrange.fix-position");
	const docx = await saveDocx(tool);
	const saved = objectNamed(docx, "Rectangle 1");
	expect(saved.xml.name).toBe("wp:inline");
	expect(saved.anchor.paragraph).toBe(1);
	expectFrame(saved, { width, height });
	for (const name of ["Oval 2", "Text Box 3"]) {
		expect(objectNamed(tool, name).wrapping).toBe("in-front");
		expect(objectNamed(docx, name).xml.name).toBe("wp:anchor");
	}
});

test("press.wrap-text.styles", async () => {
	const drawing = arranged(random("press.wrap-text.styles"));
	const styles = [
		["tight", "wp:wrapTight", false],
		["through", "wp:wrapThrough", false],
		["top-and-bottom", "wp:wrapTopAndBottom", false],
		["behind", "wp:wrapNone", true],
		["in-front", "wp:wrapNone", false],
	] as const;
	const tool = await openFile(drawing.file);
	await selectObjects(tool, "Rectangle 1");
	for (const [style, element, behind] of styles) {
		await tool.run("arrange.wrap", { style });
		expect(objectNamed(tool, "Rectangle 1").wrapping).toBe(style);
		expectFrame(objectNamed(tool, "Rectangle 1"), drawing.frame("Rectangle 1"));
		const { xml } = objectNamed(await saveDocx(tool), "Rectangle 1");
		const wrap = find(xml, element);
		expect(wrap, `${element} for ${style}`).toBeDefined();
		if (style === "tight" || style === "through") {
			expect(find(wrap, "wp:wrapPolygon"), `${style}'s wp:wrapPolygon`).toBeDefined();
		}
		if (element === "wp:wrapNone") {
			expect(flagged(xml, "behindDoc"), `behindDoc for ${style}`).toBe(behind);
		}
	}
});

async function linesOf(tool: Press): Promise<number> {
	return ((await tool.run("review.word-count")) as { lines: number }).lines;
}

test("press.wrap-text.flow", async () => {
	const values = random("press.wrap-text.flow");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const tool = await openFile(line.file);
	const size = { width: values.int(295, 305), height: values.int(120, 160) };
	const name = await drawFrame(tool, "Rectangle", { left: 72, top: 60, ...size });
	expect(await linesOf(tool)).toBe(1);
	await selectObjects(tool, name);
	await tool.run("arrange.wrap", { style: "square" });
	expect(await linesOf(tool)).toBeGreaterThanOrEqual(2);
	expect(textAt(tool, 1)).toBe(text);
	await selectObjects(tool, name);
	await tool.run("arrange.wrap", { style: "behind" });
	expect(await linesOf(tool)).toBe(1);
	expect(textAt(tool, 1)).toBe(text);
});

test("press.wrap-text.move-fix", async () => {
	const values = random("press.wrap-text.move-fix");
	const report = makeDocument(values);
	const drawn = {
		...{ left: values.int(300, 400), top: values.int(590, 610) },
		...{ width: values.int(60, 110), height: 50 },
	};
	const pushed = async (command: string) => {
		const tool = await openFile(report.file);
		const name = await drawFrame(tool, "Rectangle", drawn);
		expect(objectNamed(tool, name).anchor.paragraph).toBe(11);
		await tool.run(command);
		await place(tool, 3);
		for (let press = 0; press < 3; press++) await tool.run("text.type", { text: "\n" });
		const object = objectNamed(tool, name);
		expect(object.anchor.paragraph).toBe(14);
		return { object, saved: objectNamed(await saveDocx(tool), name) };
	};
	const fixed = await pushed("arrange.fix-position");
	expectFrame(fixed.object, drawn);
	expectAxis(fixed.saved, "V", { from: "page", offset: drawn.top });
	const moving = await pushed("arrange.move-with-text");
	expect(moving.object.top).toBeGreaterThanOrEqual(drawn.top + 30);
	expectAxis(moving.saved, "V", { from: "paragraph" });
});

test("press.wrap-text.settings", async () => {
	const command = "arrange.wrap-options";
	const tool = await openFixture("picture.docx");
	await selectObjects(tool, "Picture 1");
	const opens = { style: "in-line", sides: "both", top: 0, bottom: 0, left: 9, right: 9 };
	await expectDialog(tool, command, opens);
	const changes = [{ sides: "left" }, { top: 12 }, { bottom: 12 }, { left: 24 }, { right: 24 }];
	await expectDialog(tool, command, { style: "tight" }, { style: "tight" });
	for (const change of changes) {
		await expectDialog(tool, command, change, { style: "square", ...change });
	}
	await tool.run(command, { style: "square", sides: "largest", top: 6, left: 18 });
	const saved = objectNamed(await saveDocx(tool), "Picture 1");
	expect(saved.xml.name).toBe("wp:anchor");
	expect(find(saved.xml, "wp:wrapSquare")?.attributes.wrapText).toBe("largest");
	expectDistances(saved, { T: 6, B: 0, L: 18, R: 9 });
});

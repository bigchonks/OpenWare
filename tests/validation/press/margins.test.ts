import { expect, test } from "vitest";
import {
	find,
	isOn,
	makeChapters,
	makeShapes,
	newDocument,
	openFile,
	place,
	placeAtEnd,
	random,
	saveDocx,
	select,
	setting,
	textsIn,
} from "./support.ts";
import {
	expectDisabled,
	expectMargins,
	expectSize,
	makeSections,
	pageAt,
	savedSection,
	sectionAt,
} from "./support-pages.ts";

test("press.margins.narrow", async () => {
	const tool = await newDocument();
	await tool.run("layout.margins", { preset: "Narrow" });
	expectMargins(sectionAt(tool, 1).margins, [36, 36, 36, 36], "section 1");
	expectSize(pageAt(tool, 1), 595.3, 841.9, "page 1");
	const saved = savedSection(await saveDocx(tool), 1);
	const written = find(saved.xml, "w:pgMar")?.attributes;
	for (const side of ["top", "bottom", "left", "right"]) {
		expect(Number(written?.[`w:${side}`]), side).toBe(720);
	}
	expect(saved.margins.header).toBeCloseTo(35.4, 1);
	expect(saved.margins.footer).toBeCloseTo(35.4, 1);
	expectSize(saved, 595.3, 841.9, "the saved page");
});

test("press.margins.mirrored", async () => {
	const values = random("press.margins.mirrored");
	const book = makeChapters(values, values.int(3, 6));
	const tool = await openFile(book.file);
	await tool.run("layout.margins", { preset: "Mirrored" });
	expect(tool.state().document.mirrorMargins).toBe(true);
	expectMargins(pageAt(tool, 1).margins, [72, 72, 72, 90], "page 1");
	expectMargins(pageAt(tool, 2).margins, [72, 90, 72, 72], "page 2");
	expect(isOn(setting(await saveDocx(tool), "w:mirrorMargins"))).toBe(true);
	await tool.run("layout.margins", { preset: "Moderate" });
	expect(tool.state().document.mirrorMargins).toBe(false);
	for (const [index, page] of tool.state().pages.entries()) {
		expectMargins(page.margins, [72, 54, 72, 54], `page ${index + 1}`);
	}
});

test("press.margins.landscape", async () => {
	const tool = await newDocument();
	await tool.run("layout.margins", { preset: "Moderate" });
	await tool.run("layout.orientation", { orientation: "landscape" });
	expectSize(pageAt(tool, 1), 841.9, 595.3, "page 1");
	expectMargins(sectionAt(tool, 1).margins, [54, 72, 54, 72], "landscape");
	const size = find(savedSection(await saveDocx(tool), 1).xml, "w:pgSz")?.attributes;
	expect(size?.["w:orient"]).toBe("landscape");
	expect(Number(size?.["w:w"])).toBeGreaterThan(Number(size?.["w:h"]));
	await tool.run("layout.orientation", { orientation: "portrait" });
	expectSize(pageAt(tool, 1), 595.3, 841.9, "page 1");
	expectMargins(sectionAt(tool, 1).margins, [72, 54, 72, 54], "portrait");
});

test("press.margins.size", async () => {
	const tool = await newDocument();
	await tool.run("layout.orientation", { orientation: "landscape" });
	for (const [size, width, height] of [
		["A3", 1190.6, 841.9],
		["Letter", 792, 612],
	] as const) {
		await tool.run("layout.size", { size });
		expectSize(pageAt(tool, 1), width, height, size);
		expect(sectionAt(tool, 1).orientation).toBe("landscape");
		expectMargins(sectionAt(tool, 1).margins, [72, 72, 72, 72], size);
	}
	await tool.run("layout.orientation", { orientation: "portrait" });
	await tool.run("layout.size", { size: "A3" });
	expectSize(pageAt(tool, 1), 841.9, 1190.6, "A3 upright");
	expect(sectionAt(tool, 1).orientation).toBe("portrait");
});

test("press.margins.section", async () => {
	const values = random("press.margins.section");
	const made = makeSections(values, [values.int(3, 5)]);
	const tool = await openFile(made.file);
	const orientations = () => tool.state().document.sections.map((section) => section.orientation);
	await place(tool, 2);
	await tool.run("layout.orientation", { orientation: "landscape" });
	expect(orientations()).toEqual(["portrait", "landscape"]);
	expectSize(pageAt(tool, 1), 595.3, 841.9, "page 1");
	expectSize(pageAt(tool, 2), 841.9, 595.3, "page 2");
	await select(tool, { paragraph: 1, start: 0, to: 2, end: 5 });
	await tool.run("layout.margins", { preset: "Narrow" });
	for (const section of [1, 2]) {
		expectMargins(sectionAt(tool, section).margins, [36, 36, 36, 36], `section ${section}`);
	}
	expect(orientations()).toEqual(["portrait", "landscape"]);
	await placeAtEnd(tool, 1);
	await tool.run("text.delete");
	expect(textsIn(tool)).toEqual([made.line.paragraph(1).text]);
	expect(orientations()).toEqual(["landscape"]);
	expect(tool.state().pages).toHaveLength(1);
	expectSize(pageAt(tool, 1), 841.9, 595.3, "the page left");
	expectMargins(sectionAt(tool, 1).margins, [36, 36, 36, 36], "the section left");
});

test("press.margins.disabled", async () => {
	const drawing = makeShapes(random("press.margins.disabled"));
	const tool = await openFile(drawing.file);
	await place(tool, 1, 0, { object: "Text Box 3" });
	expectDisabled(tool, ["layout.margins", "layout.orientation", "layout.size"]);
	await tool.run("layout.margins", { preset: "Wide" }).catch(() => undefined);
	expectMargins(sectionAt(tool, 1).margins, [72, 72, 72, 72], "section 1");
});

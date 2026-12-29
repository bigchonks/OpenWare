// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { changeSlides, documentPackage, presentation } from "../../model/document.ts";
import { type OfficePackage, readPart, withPart } from "../../model/package.ts";
import { mainPart } from "../../model/presentation.ts";
import { findChild, replaceElement, type XmlElement } from "../../model/xml.ts";

let tool: ReturnType<typeof createSession>;

const size = () => tool.state().presentation.size;
const objects = () => tool.state().slides[0]?.objects ?? [];
const objectNamed = (name: string) => objects().find((object) => object.name === name);

function openPackage(): OfficePackage {
	const pack = documentPackage();
	if (pack === null) throw new Error("There is no presentation");
	return pack;
}

const mainRoot = () => readPart(openPackage(), mainPart(openPackage()));

const shown = async (settings: Record<string, unknown> = {}) =>
	(await tool.run("dialog.settings", { command: "design.slide-size", settings })) as Record<
		string,
		unknown
	>;

/** Changes an element of the first slide, as a file made elsewhere may have it. */
function edit(path: string, change: (found: XmlElement) => XmlElement): void {
	const [pack, slide] = [openPackage(), presentation()?.slides[0]];
	const found = findChild(slide?.objects.at(-1)?.source, path);
	if (slide === undefined || found === undefined) throw new Error(`There is no ${path}`);
	const root = readPart(pack, slide.path);
	changeSlides(withPart(pack, slide.path, replaceElement(root, found, change(found))));
}

/** A presentation of one slide with the layout Blank. */
beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("slide.layout", { layout: "Blank" });
	await tool.run("select.all");
	await tool.run("edit.delete");
});

async function drawRectangle(): Promise<void> {
	await tool.run("shape.draw", {
		shape: "Rectangle",
		x: 240,
		y: 135,
		toX: 480,
		toY: 270,
	});
}

describe("design.slide-size-standard", () => {
	it("asks how to scale the content, and changes nothing without an answer", async () => {
		await drawRectangle();
		const before = documentPackage();
		await expect(tool.run("design.slide-size-standard")).rejects.toThrow(/maximise the size/);
		expect(documentPackage()).toBe(before);
		expect(tool.state().problem).toBeNull();
	});

	it("scales what groups hold with them, and is one step to undo", async () => {
		await drawRectangle();
		await tool.run("edit.duplicate");
		await tool.run("select.all");
		await tool.run("arrange.group");
		const [before] = objects();
		await tool.run("design.slide-size-standard", { fit: "ensure-fit" });
		const [after] = objects();
		expect(after?.left).toBeCloseTo((before?.left ?? 0) * 0.75, 2);
		expect(after?.top).toBeCloseTo((before?.top ?? 0) * 0.75 + 67.5, 2);
		expect(after?.children[0]?.width).toBeCloseTo(180, 2);
		expect(tool.state().history.undo[0]).toBe("Slide Size");
		await tool.run("edit.undo");
		expect(size()).toEqual({ width: 960, height: 540 });
		expect(objects()[0]).toEqual(before);
	});

	it("scales a table's columns and rows", async () => {
		await tool.run("table.insert", { columns: 2, rows: 2 });
		// A selected table is made to fit its text.
		await tool.run("slide.select", { slide: 1 });
		const before = objects()[0]?.table;
		await tool.run("design.slide-size-standard", { fit: "ensure-fit" });
		const after = objects()[0]?.table;
		expect(after?.columns[0]).toBeCloseTo((before?.columns[0] ?? 0) * 0.75, 1);
		expect(after?.rows[0]).toBeCloseTo((before?.rows[0] ?? 0) * 0.75, 1);
	});

	it("scales the size of text with its object", async () => {
		await drawRectangle();
		await tool.run("text.edit", { object: objects()[0]?.name });
		await tool.run("text.type", { text: "Words" });
		await tool.run("select.none");
		await tool.run("text.font-size", { size: 40 });
		await tool.run("design.slide-size-standard", { fit: "ensure-fit" });
		expect(objects()[0]?.text?.paragraphs[0]?.runs[0]?.size).toBe(30);
	});

	it("stretches the layouts to the slide, so that new slides fit it", async () => {
		await tool.run("design.slide-size-standard");
		await tool.run("slide.new", { layout: "Title Only" });
		const title = tool.state().slides[1]?.objects[0];
		expect(title?.left).toBeCloseTo(49.5, 1);
		expect(title?.width).toBeCloseTo(621, 1);
	});

	it("does nothing when the slides have that size already", async () => {
		await tool.run("design.slide-size-standard");
		const before = documentPackage();
		await tool.run("design.slide-size-standard");
		expect(documentPackage()).toBe(before);
	});
});

describe("design.slide-size", () => {
	it("opens on what was set before, also in a file", async () => {
		await tool.run("design.slide-size", {
			slidesFor: "A4 Paper (210x297 mm)",
			orientation: "portrait",
			notesOrientation: "landscape",
			numberFrom: 5,
		});
		const expected = {
			slidesFor: "A4 Paper (210x297 mm)",
			width: 540,
			height: 780,
			numberFrom: 5,
			orientation: "portrait",
			notesOrientation: "landscape",
		};
		expect(await shown()).toEqual(expected);
		await tool.open([await tool.save()]);
		expect(await shown()).toEqual(expected);
		expect(findChild(mainRoot(), "p:sldSz")?.attributes.type).toBe("A4");
	});

	it("reads Custom once a side is typed, and keeps the orientation when a preset is chosen", async () => {
		expect(await shown({ width: 700 })).toMatchObject({ slidesFor: "Custom", width: 700 });
		expect(await shown({ height: 1000 })).toMatchObject({ orientation: "portrait" });
		await tool.run("design.slide-size", { orientation: "portrait" });
		expect(await shown({ slidesFor: "Letter Paper (8.5x11 in)" })).toMatchObject({
			width: 540,
			height: 720,
			orientation: "portrait",
		});
	});

	it("counts slide numbers from the number given", async () => {
		await tool.run("shape.draw", { shape: "Text Box", x: 9, y: 9, toX: 99, toY: 39 });
		await tool.run("text.type", { text: "n" });
		edit("p:txBody/a:p/a:r", (run) => ({
			...run,
			name: "a:fld",
			attributes: { id: "{7F0C2B5E-3D1A-4E8B-9C6F-2A4D8E1B5C70}", type: "slidenum" },
		}));
		await tool.run("design.slide-size", { numberFrom: 12 });
		const text = () =>
			objects()[0]
				?.text?.paragraphs[0]?.runs.map((run) => run.text)
				.join("");
		expect(text()).toBe("12");
		await tool.run("text.edit", { object: objects()[0]?.name });
		await tool.run("text.type", { text: "!" });
		expect(text()).toBe("12!");
	});

	it("turns the notes pages, and fits the slide's picture on them to its shape", async () => {
		await tool.run("slide.notes", { text: "Say this" });
		await tool.run("design.slide-size", {
			slidesFor: "On-screen Show (4:3)",
			notesOrientation: "landscape",
		});
		expect(presentation()?.notesSize).toEqual({ width: 720, height: 540 });
		const page = presentation()?.slides[0]?.notesPage?.objects ?? [];
		const image = page.find(({ placeholder }) => placeholder === "sldImg");
		const body = page.find(({ placeholder }) => placeholder === "body");
		expect((image?.width ?? 0) / (image?.height ?? 1)).toBeCloseTo(4 / 3, 2);
		expect((image?.top ?? 0) + (image?.height ?? 0)).toBeLessThanOrEqual(body?.top ?? 0);
		expect(body?.width).toBeCloseTo(576, 1);
	});

	it("answers bad arguments with a problem and changes nothing", async () => {
		const before = documentPackage();
		const bad = [
			{ width: 1e300 },
			{ width: 71 },
			{ height: Number.NaN },
			{ height: "540" },
			{ slidesFor: "Poster" },
			{ numberFrom: 10_000 },
			{ numberFrom: -1 },
			{ orientation: "round" },
			{ notesOrientation: null },
			{ fit: "squeeze" },
		];
		for (const args of bad) {
			await expect(tool.run("design.slide-size", args)).rejects.toThrow();
			expect(documentPackage()).toBe(before);
		}
		await tool.run("design.slide-size", { width: 4033 }).catch(() => undefined);
		expect(tool.state().problem).toBe("Width must be from 72 to 4032 pt.");
	});
});

it("leaves an object that turns on its side turned as it was", async () => {
	await drawRectangle();
	await tool.run("arrange.rotate-right");
	const [name, before] = [objects()[0]?.name ?? "", objects()[0]];
	await tool.run("design.slide-size-standard", { fit: "maximise" });
	expect(objectNamed(name)).toEqual({ ...before, left: (before?.left ?? 0) - 120 });
});

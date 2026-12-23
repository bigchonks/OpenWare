import { expect, test } from "vitest";
import {
	dialogSettings,
	expectNear,
	expectSettings,
	makeDocument,
	makeLine,
	newDocument,
	openFile,
	openFixture,
	type Press,
	place,
	png,
	problemAfter,
	random,
	saveDocx,
	TOLERANCE,
	textsIn,
	word,
	writeDocx,
} from "./support.ts";
import {
	everyWatermark,
	headerParts,
	randomHex,
	twoSections,
	vmlImages,
	vmlPicture,
	watermarksIn,
} from "./support-styles.ts";

const DESIGNS = ["CONFIDENTIAL", "DO NOT COPY", "DRAFT", "SAMPLE", "ASAP", "URGENT"];
const HEADER = { header: "primary", section: 1 } as const;
const watermarks = (tool: Press) => tool.state().pages.map((page) => page.watermark);

test("press.watermark.confidential", async () => {
	const text = random("press.watermark.confidential").pick(DESIGNS);
	const tool = await newDocument();
	await tool.run("design.watermark", { design: `${text} 1` });
	expect(watermarks(tool)).toMatchObject([
		{ kind: "text", text, colour: "#C0C0C0", semitransparent: true, layout: "Diagonal" },
	]);
	const docx = await saveDocx(tool);
	const parts = headerParts(docx);
	for (const kind of ["primary", "first", "even"] as const) {
		expect(watermarksIn(docx, parts[kind]), `the ${kind} header`).toEqual([text]);
	}
	expect(textsIn(tool)).toEqual([""]);
	expect(textsIn(docx)).toEqual([""]);
});

test("press.watermark.replace", async () => {
	const values = random("press.watermark.replace");
	const line = makeLine(values);
	const header = word(values);
	const [first, second] = values.shuffle(DESIGNS);
	const bytes = writeDocx({ ...line.spec, page: { header } });
	const tool = await openFile({ name: line.file.name, bytes });
	await tool.run("design.watermark", { design: `${first} 1` });
	await tool.run("design.watermark", { design: `${second} 2` });
	expect(watermarks(tool)).toMatchObject([{ text: second, layout: "Horizontal" }]);
	expect(textsIn(tool, HEADER)).toEqual([header]);
	expect(everyWatermark(await saveDocx(tool))).toEqual([second]);
	await tool.run("design.remove-watermark");
	expect(watermarks(tool)).toEqual([null]);
	expect(textsIn(tool, HEADER)).toEqual([header]);
	expect(everyWatermark(await saveDocx(tool))).toEqual([]);
});

test("press.watermark.text", async () => {
	const values = random("press.watermark.text");
	const report = makeDocument(values);
	const text = `${word(values)} ${word(values)}`.toUpperCase();
	const size = values.pick(["60", "72", "80", "96"]);
	const colour = randomHex(values);
	const tool = await openFile(report.file);
	const kind = "Text watermark";
	const settings = { kind, text, size, colour, layout: "Horizontal", semitransparent: false };
	await tool.run("design.custom-watermark", settings);
	const expected = {
		...{ kind: "text", text, font: "Carlito", size: Number(size), colour },
		...{ semitransparent: false, layout: "Horizontal" },
	};
	expect(watermarks(tool)).toEqual([expected]);
	expect(
		await problemAfter(tool, () => tool.run("design.custom-watermark", { kind, text: "" })),
	).toBe("Enter the watermark's text.");
	expect(watermarks(tool)).toEqual([expected]);
});

test("press.watermark.picture", async () => {
	const values = random("press.watermark.picture");
	const report = makeDocument(values);
	const [width, height] = [values.int(40, 90) * 4, values.int(40, 90) * 4];
	const [left, right] = [randomHex(values), randomHex(values)];
	const bytes = png(width, height, (x) => (x < width / 2 ? left : right));
	const [scale, share] = values.pick([
		["50%", 0.5],
		["150%", 1.5],
	] as const);
	const tool = await openFile(report.file);
	await tool.run("design.custom-watermark", {
		kind: "Picture watermark",
		files: [{ name: `${word(values).toLowerCase()}.png`, bytes }],
		scale,
	});
	const [watermark] = watermarks(tool);
	if (watermark?.kind !== "picture") throw new Error("The page shows no picture watermark");
	expectNear(watermark.width, width * 0.75 * share, TOLERANCE.length, "the picture's width");
	expectNear(watermark.height, height * 0.75 * share, TOLERANCE.length, "the picture's height");
	expect(watermark.washout).toBe(true);
	const docx = await saveDocx(tool);
	const part = headerParts(docx).primary ?? "";
	const [image] = vmlImages(docx, part);
	expect(vmlPicture(docx, part, image)).toMatchObject({ width, height });
});

test("press.watermark.sections", async () => {
	const values = random("press.watermark.sections");
	const { file } = twoSections(makeLine(values), values.int(2, 6));
	const text = values.pick(DESIGNS);
	const design = `${text} 1`;
	const shown = () => watermarks(tool).map((each) => (each?.kind === "text" ? each.text : each));
	const tool = await openFile(file);
	await place(tool, 2);
	await tool.run("design.watermark", { design });
	expect(shown()).toEqual([text, text]);
	await tool.run("design.remove-watermark");
	expect(shown()).toEqual([null, null]);
	await tool.run("header.edit", { page: 2 });
	await tool.run("header.link-to-previous", { on: false });
	await tool.run("header.close");
	await tool.run("design.watermark", { design });
	expect(shown()).toEqual([null, text]);
});

test("press.watermark.settings", async () => {
	const tool = await openFixture("report.docx");
	await expectSettings(tool, "press.watermark");
	await tool.run("design.watermark", { design: "CONFIDENTIAL 2" });
	expect(await dialogSettings(tool, "design.custom-watermark")).toMatchObject({
		kind: "Text watermark",
		text: "CONFIDENTIAL",
		layout: "Horizontal",
		colour: "#C0C0C0",
	});
});

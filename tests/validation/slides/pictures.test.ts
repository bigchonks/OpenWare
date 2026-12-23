import { expect, test } from "vitest";
import {
	expectFrame,
	find,
	fixture,
	objectNamed,
	objectNames,
	openFixture,
	problemAfter,
	random,
	savePptx,
	slideAt,
} from "./support.ts";
import {
	expectSamePicture,
	fittedIn,
	makePicture,
	makeSvg,
	menuAfterView,
	POINTS_PER_PIXEL,
	pictureOf,
	savedPicture,
	savedSvg,
	textFile,
} from "./support-media.ts";

test("slides.pictures.insert", async () => {
	const picture = makePicture(random("slides.pictures.insert"));
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [picture.file] });
	expect(objectNames(slideAt(tool, 1))).toEqual(["Picture 1"]);
	const object = objectNamed(tool, "Picture 1", 1);
	expect(object.kind).toBe("picture");
	expectFrame(object, picture.frame);
	expect(tool.state().selection.objects).toEqual(["Picture 1"]);
	expect(menuAfterView(tool)).toBe("Picture");
	const { shape, image } = savedPicture(await savePptx(tool), "Picture 1");
	expect(find(shape.xml, "p:nvPicPr/p:cNvPr")?.attributes.descr ?? "", "alt text").toBe("");
	expectSamePicture(image, picture);
});

test("slides.pictures.large", async () => {
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [fixture("photo.jpg")] });
	expectFrame(objectNamed(tool, "Picture 1", 1), { left: 120, top: 0, width: 720, height: 540 });
	const { image } = savedPicture(await savePptx(tool), "Picture 1");
	expect(image.info).toEqual({ format: "jpeg", width: 1600, height: 1200 });
});

test("slides.pictures.several", async () => {
	const values = random("slides.pictures.several");
	const picture = makePicture(values);
	const svg = makeSvg(values, [picture.stem]);
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [picture.file, svg.file] });
	expect(objectNames(slideAt(tool, 1))).toEqual(["Picture 1", "Picture 2"]);
	expectFrame(objectNamed(tool, "Picture 1", 1), picture.frame);
	expectFrame(objectNamed(tool, "Picture 2", 1), svg.frame);
	expect(tool.state().selection.objects).toEqual(["Picture 1", "Picture 2"]);
	const pptx = await savePptx(tool);
	const { slide, shape, image } = savedPicture(pptx, "Picture 2");
	const stored = savedSvg(pptx, slide, shape);
	expect(stored?.info, "the asvg:svgBlip's image").toEqual({
		format: "svg",
		width: svg.width,
		height: svg.height,
	});
	expect(pptx.contentType(stored?.path ?? "")).toBe("image/svg+xml");
	expect(image.info.format, "the a:blip's copy").toBe("png");
});

test("slides.pictures.invalid", async () => {
	const values = random("slides.pictures.invalid");
	const notes = textFile(values);
	const tool = await openFixture("blank.pptx");
	const problem = await problemAfter(tool, () => tool.run("insert.pictures", { files: [notes] }));
	expect(problem).toContain(notes.name);
	expect(objectNames(slideAt(tool, 1))).toEqual([]);
});

test("slides.pictures.change", async () => {
	const values = random("slides.pictures.change");
	const picture = makePicture(values);
	const svg = makeSvg(values, [picture.stem]);
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [picture.file] });
	await tool.run("picture.change", { files: [svg.file] });
	expect(objectNames(slideAt(tool, 1))).toEqual(["Picture 1"]);
	const object = objectNamed(tool, "Picture 1", 1);
	expect(pictureOf(object).image).toEqual({ format: "svg", width: svg.width, height: svg.height });
	expectFrame(object, fittedIn(svg.width / svg.height, picture.frame));
});

test("slides.pictures.reset-size", async () => {
	const values = random("slides.pictures.reset-size");
	const picture = makePicture(values);
	const svg = makeSvg(values, [picture.stem]);
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [picture.file] });
	await tool.run("picture.change", { files: [svg.file] });
	const changed = fittedIn(svg.width / svg.height, picture.frame);
	await tool.run("picture.reset");
	expectFrame(objectNamed(tool, "Picture 1", 1), changed);
	await tool.run("picture.reset-size");
	expectFrame(objectNamed(tool, "Picture 1", 1), {
		left: changed.left,
		top: changed.top,
		width: svg.width * POINTS_PER_PIXEL,
		height: svg.height * POINTS_PER_PIXEL,
	});
});

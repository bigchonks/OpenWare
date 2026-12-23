import { expect, test } from "vitest";
import type { SlideObject } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	expectFrame,
	find,
	fixture,
	numberAt,
	openFixture,
	problemAfter,
	random,
	savePptx,
	slideAt,
	TOLERANCE,
	textOf,
	themeOf,
} from "./support.ts";
import {
	blipOf,
	expectDialog,
	makePicture,
	makeSvg,
	pictureOf,
	savedSlide,
	slideFilling,
} from "./support-media.ts";

/** The pictures of a slide, back to front. */
function picturesOn(objects: readonly SlideObject[]): SlideObject[] {
	return objects.filter((object) => object.kind === "picture");
}

test("slides.photo-album.create", async () => {
	const picture = makePicture(random("slides.photo-album.create"));
	const tool = await openFixture("deck.pptx");
	await tool.run("insert.photo-album", { pictures: [picture.file, fixture("photo.jpg")] });
	const { slides } = tool.state();
	expect(slides.map((slide) => slide.layout)).toEqual(["Title Slide", "Blank", "Blank"]);
	expect(slideAt(tool, 1).name).toBe("Photo Album");
	expect(themeOf(tool, 1).name).toBe("Openware");
	const shown = [
		{
			image: { format: "png", width: picture.width, height: picture.height },
			frame: slideFilling(picture.width, picture.height),
		},
		{
			image: { format: "jpeg", width: 1600, height: 1200 },
			frame: { left: 120, top: 0, width: 720, height: 540 },
		},
	];
	for (const [index, { image, frame }] of shown.entries()) {
		const objects = slideAt(tool, index + 2).objects;
		expect(
			objects.map((object) => object.kind),
			`slide ${index + 2}'s objects`,
		).toEqual(["picture"]);
		const [held] = objects as [SlideObject];
		expect(pictureOf(held).image).toEqual(image);
		expectFrame(held, frame);
	}
});

test("slides.photo-album.captions", async () => {
	const values = random("slides.photo-album.captions");
	const picture = makePicture(values);
	const svg = makeSvg(values, [picture.stem]);
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.photo-album", {
		pictures: [picture.file, svg.file],
		pictureLayout: "2 pictures",
		captions: true,
	});
	expect(tool.state().slides).toHaveLength(2);
	const objects = slideAt(tool, 2).objects;
	const pictures = picturesOn(objects);
	expect(pictures.map((each) => pictureOf(each).image.format).sort()).toEqual(["png", "svg"]);
	const boxes = objects.filter((object) => object.kind === "text-box");
	expect(boxes.map(textOf).sort()).toEqual([picture.stem, svg.stem].sort());
	const made = [
		{ stem: picture.stem, format: "png" },
		{ stem: svg.stem, format: "svg" },
	];
	for (const { stem, format } of made) {
		const shown = pictures.find((each) => pictureOf(each).image.format === format) as SlideObject;
		const caption = boxes.find((box) => textOf(box) === stem) as SlideObject;
		expect(caption.top, `${stem}'s caption is below it`).toBeGreaterThanOrEqual(
			shown.top + shown.height - TOLERANCE.about,
		);
		const centre = caption.left + caption.width / 2;
		expect(centre, `${stem}'s caption is under it`).toBeGreaterThan(shown.left);
		expect(centre, `${stem}'s caption is under it`).toBeLessThan(shown.left + shown.width);
	}
});

test("slides.photo-album.frames", async () => {
	const picture = makePicture(random("slides.photo-album.frames"));
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.photo-album", {
		pictures: [picture.file],
		pictureLayout: "1 picture",
		frameShape: "White Frame",
		blackAndWhite: true,
	});
	const slide = savedSlide(await savePptx(tool, { format: "pptx" }), 2);
	const shapes = slide.shapes.filter((shape) => shape.kind === "picture");
	expect(shapes, "the album's pictures").toHaveLength(1);
	const [shape] = shapes;
	if (shape === undefined) throw new Error("The album's slide holds no picture");
	expect(find(blipOf(shape), "a:grayscl"), "a:grayscl").toBeDefined();
	expect(numberAt(shape.line?.xml, "w"), "a:ln w").toBe(76_200);
	expect(shape.line?.fill?.colour).toMatchObject({ kind: "rgb", value: "FFFFFF" });
});

test("slides.photo-album.fit-to-slide", async () => {
	const picture = makePicture(random("slides.photo-album.fit-to-slide"));
	const tool = await openFixture("blank.pptx");
	const album = { pictures: [picture.file], pictureLayout: "Fit to slide" };
	const captions = await problemAfter(tool, () =>
		tool.run("insert.photo-album", { ...album, captions: true }),
	);
	expect(captions.toLowerCase()).toContain("captions below all pictures");
	const frame = await problemAfter(tool, () =>
		tool.run("insert.photo-album", { ...album, frameShape: "White Frame" }),
	);
	expect(frame.toLowerCase()).toContain("frame shape");
	expect(tool.state().presentation.name).toBe("blank.pptx");
	expect(tool.state().slides.map((slide) => [slide.layout, slide.objects.length])).toEqual([
		["Blank", 0],
	]);
});

test("slides.photo-album.edit", async () => {
	const values = random("slides.photo-album.edit");
	const picture = makePicture(values);
	const svg = makeSvg(values, [picture.stem]);
	const tool = await openFixture("deck.pptx");
	expect(tool.state().disabled).toContain("insert.edit-photo-album");
	await tool.run("insert.photo-album", { pictures: [picture.file, svg.file] });
	await tool.run("insert.edit-photo-album", { pictureLayout: "2 pictures" });
	expect(tool.state().slides).toHaveLength(2);
	expect(slideAt(tool, 1).name).toBe("Photo Album");
	const images = picturesOn(slideAt(tool, 2).objects).map((each) => pictureOf(each).image);
	expect(images).toHaveLength(2);
	expect(images).toEqual(
		expect.arrayContaining([
			{ format: "png", width: picture.width, height: picture.height },
			{ format: "svg", width: svg.width, height: svg.height },
		]),
	);
});

test("slides.photo-album.settings", async () => {
	const values = random("slides.photo-album.settings");
	const pictureLayout = values.pick([
		"1 picture",
		"2 pictures",
		"4 pictures",
		"1 picture with title",
		"2 pictures with title",
		"4 pictures with title",
	]);
	const frameShape = values.pick([
		"Rounded",
		"White Frame",
		"Black Frame",
		"Double Black Frame",
		"Centre Shadow",
		"Soft Edges",
	]);
	const tool = await openFixture("blank.pptx");
	// Frame shape and Captions are disabled with Fit to slide, so they change with another layout.
	await expectDialog(
		tool,
		"insert.photo-album",
		{
			pictureLayout: "Fit to slide",
			frameShape: "Rectangle",
			captions: false,
			blackAndWhite: false,
		},
		[
			{ pictureLayout },
			{ pictureLayout, frameShape },
			{ pictureLayout, captions: true },
			{ blackAndWhite: true },
		],
	);
});

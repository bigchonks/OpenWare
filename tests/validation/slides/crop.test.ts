import { expect, test } from "vitest";
import {
	expectFrame,
	expectNear,
	objectNamed,
	openFixture,
	random,
	savePptx,
	TOLERANCE,
} from "./support.ts";
import { cropTolerance, makePicture, pictureOf, savedPicture, srcRect } from "./support-media.ts";

test("slides.crop.edges", async () => {
	const values = random("slides.crop.edges");
	const picture = makePicture(values);
	const { frame } = picture;
	const left = values.int(5, Math.floor(frame.width * 0.4));
	const right = values.int(5, Math.floor(frame.width * 0.4));
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [picture.file] });
	await tool.run("picture.crop-mode", { on: true });
	await tool.run("picture.crop", { left, right });
	expectFrame(objectNamed(tool, "Picture 1", 1), {
		left: frame.left + left,
		top: frame.top,
		width: frame.width - left - right,
		height: frame.height,
	});
	const rect = srcRect(savedPicture(await savePptx(tool), "Picture 1").shape);
	const tolerance = cropTolerance(frame.width);
	expectNear(rect.l, (left / frame.width) * 100_000, tolerance, "a:srcRect l");
	expectNear(rect.r, (right / frame.width) * 100_000, tolerance, "a:srcRect r");
});

test("slides.crop.outcrop", async () => {
	const values = random("slides.crop.outcrop");
	const picture = makePicture(values);
	const { frame } = picture;
	const outwards = values.int(10, 120);
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [picture.file] });
	await tool.run("picture.crop-mode", { on: true });
	await tool.run("picture.crop", { right: -outwards });
	const object = objectNamed(tool, "Picture 1", 1);
	expectFrame(object, { ...frame, width: frame.width + outwards });
	expectNear(pictureOf(object).pictureWidth, frame.width, TOLERANCE.length, "Picture width");
	const rect = srcRect(savedPicture(await savePptx(tool), "Picture 1").shape);
	expectNear(
		rect.r,
		(-outwards / frame.width) * 100_000,
		cropTolerance(frame.width),
		"a:srcRect r",
	);
});

test("slides.crop.shape", async () => {
	const picture = makePicture(random("slides.crop.shape"));
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [picture.file] });
	await tool.run("picture.crop-to-shape", { shape: "Oval" });
	expectFrame(objectNamed(tool, "Picture 1", 1), picture.frame);
	expect(savedPicture(await savePptx(tool), "Picture 1").shape.geometry).toBe("ellipse");
	await tool.run("picture.crop-to-shape", { shape: "Rectangle" });
	expectFrame(objectNamed(tool, "Picture 1", 1), picture.frame);
	expect(savedPicture(await savePptx(tool), "Picture 1").shape.geometry).toBe("rect");
});

test("slides.crop.ratio", async () => {
	const picture = makePicture(random("slides.crop.ratio"), { landscape: true });
	const { frame } = picture;
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [picture.file] });
	await tool.run("picture.aspect-ratio", { ratio: "1:1" });
	const object = objectNamed(tool, "Picture 1", 1);
	expectFrame(object, {
		left: frame.left + (frame.width - frame.height) / 2,
		top: frame.top,
		width: frame.height,
		height: frame.height,
	});
	expect(pictureOf(object).cropping, "crop mode").toBe(true);
	const rect = srcRect(savedPicture(await savePptx(tool), "Picture 1").shape);
	const side = ((frame.width - frame.height) / 2 / frame.width) * 100_000;
	expectNear(rect.l, side, cropTolerance(frame.width), "a:srcRect l");
	expectNear(rect.r, side, cropTolerance(frame.width), "a:srcRect r");
	expect([rect.t, rect.b], "a:srcRect t and b").toEqual([0, 0]);
});

test("slides.crop.fit-fill", async () => {
	const picture = makePicture(random("slides.crop.fit-fill"), { landscape: true });
	const { frame } = picture;
	const aspect = picture.width / picture.height;
	const square = {
		left: frame.left + (frame.width - frame.height) / 2,
		top: frame.top,
		width: frame.height,
		height: frame.height,
	};
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [picture.file] });
	await tool.run("picture.aspect-ratio", { ratio: "1:1" });
	await tool.run("picture.crop-fit");
	expectFrame(objectNamed(tool, "Picture 1", 1), square);
	const fit = srcRect(savedPicture(await savePptx(tool), "Picture 1").shape);
	// Fit shows the whole picture square.width wide, so square.height / aspect high, centred.
	const empty = -((aspect - 1) / 2) * 100_000;
	const shown = cropTolerance(square.width / aspect);
	expectNear(fit.t, empty, shown, "a:srcRect t after Fit");
	expectNear(fit.b, empty, shown, "a:srcRect b after Fit");
	expect([fit.l, fit.r], "a:srcRect l and r after Fit").toEqual([0, 0]);
	await tool.run("picture.crop-fill");
	expectFrame(objectNamed(tool, "Picture 1", 1), square);
	const fill = srcRect(savedPicture(await savePptx(tool), "Picture 1").shape);
	// Fill shows the picture square.height high, so square.height * aspect wide, centred.
	const cut = ((aspect - 1) / (2 * aspect)) * 100_000;
	expectNear(fill.l, cut, cropTolerance(frame.width), "a:srcRect l after Fill");
	expectNear(fill.r, cut, cropTolerance(frame.width), "a:srcRect r after Fill");
	expect([fill.t, fill.b], "a:srcRect t and b after Fill").toEqual([0, 0]);
});

test("slides.crop.pane", async () => {
	const values = random("slides.crop.pane");
	const picture = makePicture(values);
	const { frame } = picture;
	const cropWidth = values.int(Math.ceil(frame.width * 0.3), Math.floor(frame.width * 0.9));
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [picture.file] });
	await tool.run("picture.crop-position", { cropWidth });
	const object = objectNamed(tool, "Picture 1", 1);
	expectFrame(object, { ...frame, width: cropWidth });
	expectNear(pictureOf(object).pictureWidth, frame.width, TOLERANCE.length, "Picture width");
	const rect = srcRect(savedPicture(await savePptx(tool), "Picture 1").shape);
	expectNear(
		rect.r,
		((frame.width - cropWidth) / frame.width) * 100_000,
		cropTolerance(frame.width),
		"a:srcRect r",
	);
});

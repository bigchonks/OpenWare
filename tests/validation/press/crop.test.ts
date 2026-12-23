import { expect, test } from "vitest";
import { expectNear, objectNamed, problemAfter, random, TOLERANCE, textAt } from "./support.ts";
import {
	cropTolerance,
	expectSize,
	OBJECT,
	openPicture,
	pictureOf,
	savePicture,
	srcRect,
} from "./support-media.ts";

test("press.crop.edges", async () => {
	const values = random("press.crop.edges");
	const { tool, picture } = await openPicture(values);
	const { width, height } = picture.frame;
	const [left, right] = [values.int(20, 80), values.int(20, 80)];
	await tool.run("picture.crop-mode", { on: true });
	await tool.run("picture.crop", { left, right });
	expectSize(objectNamed(tool, "Picture 1"), { width: width - left - right, height });
	expectNear(pictureOf(tool).pictureWidth, width, TOLERANCE.length, "Picture width");
	expect(textAt(tool, 2)).toBe(OBJECT);
	const rect = srcRect((await savePicture(tool)).object);
	expectNear(rect.l, (left / width) * 100_000, cropTolerance(width), "a:srcRect l");
	expectNear(rect.r, (right / width) * 100_000, cropTolerance(width), "a:srcRect r");
	expect([rect.t, rect.b], "a:srcRect t and b").toEqual([0, 0]);
});

test("press.crop.outcrop", async () => {
	const values = random("press.crop.outcrop");
	const { tool, picture } = await openPicture(values);
	const { width, height } = picture.frame;
	const outwards = values.int(5, 30);
	await tool.run("picture.crop-mode", { on: true });
	await tool.run("picture.crop", { right: -outwards });
	expectSize(objectNamed(tool, "Picture 1"), { width: width + outwards, height });
	expectNear(pictureOf(tool).pictureWidth, width, TOLERANCE.length, "Picture width");
	const rect = srcRect((await savePicture(tool)).object);
	expectNear(rect.r, (-outwards / width) * 100_000, cropTolerance(width), "a:srcRect r");
});

test("press.crop.shape", async () => {
	const { tool, picture } = await openPicture(random("press.crop.shape"));
	for (const [shape, preset] of [
		["Oval", "ellipse"],
		["Rectangle", "rect"],
	]) {
		await tool.run("picture.crop-to-shape", { shape });
		expectSize(objectNamed(tool, "Picture 1"), picture.frame);
		expect((await savePicture(tool)).object.geometry).toBe(preset);
	}
});

test("press.crop.ratio", async () => {
	const { tool, picture } = await openPicture(random("press.crop.ratio"));
	const { width, height } = picture.frame;
	await tool.run("picture.aspect-ratio", { ratio: "1:1" });
	expectSize(objectNamed(tool, "Picture 1"), { width: height, height });
	expect(pictureOf(tool).cropping, "crop mode").toBe(true);
	const rect = srcRect((await savePicture(tool)).object);
	const side = ((width - height) / 2 / width) * 100_000;
	expectNear(rect.l, side, cropTolerance(width), "a:srcRect l");
	expectNear(rect.r, side, cropTolerance(width), "a:srcRect r");
	expect([rect.t, rect.b], "a:srcRect t and b").toEqual([0, 0]);
});

test("press.crop.fit-fill", async () => {
	const { tool, picture } = await openPicture(random("press.crop.fit-fill"));
	const { width, height } = picture.frame;
	const aspect = width / height;
	const square = { width: height, height };
	await tool.run("picture.aspect-ratio", { ratio: "1:1" });
	await tool.run("picture.crop-fit");
	expectSize(objectNamed(tool, "Picture 1"), square);
	const fit = srcRect((await savePicture(tool)).object);
	// The whole picture is as wide as the frame, so height / aspect high, with empty space above and below it.
	const empty = -((aspect - 1) / 2) * 100_000;
	expectNear(fit.t, empty, cropTolerance(height / aspect), "a:srcRect t after Fit");
	expectNear(fit.b, empty, cropTolerance(height / aspect), "a:srcRect b after Fit");
	expect([fit.l, fit.r], "a:srcRect l and r after Fit").toEqual([0, 0]);
	await tool.run("picture.crop-fill");
	expectSize(objectNamed(tool, "Picture 1"), square);
	const fill = srcRect((await savePicture(tool)).object);
	// The picture is as high as the frame, so height * aspect wide, cut on both sides.
	const cut = ((aspect - 1) / (2 * aspect)) * 100_000;
	expectNear(fill.l, cut, cropTolerance(width), "a:srcRect l after Fill");
	expectNear(fill.r, cut, cropTolerance(width), "a:srcRect r after Fill");
	expect([fill.t, fill.b], "a:srcRect t and b after Fill").toEqual([0, 0]);
});

test("press.crop.pane", async () => {
	const values = random("press.crop.pane");
	const { tool, picture } = await openPicture(values);
	const { width, height } = picture.frame;
	const cropWidth = values.int(60, 150);
	await tool.run("picture.crop-position", { cropWidth });
	expectSize(objectNamed(tool, "Picture 1"), { width: cropWidth, height });
	expectNear(pictureOf(tool).pictureWidth, width, TOLERANCE.length, "Picture width");
	const rect = srcRect((await savePicture(tool)).object);
	const cut = ((width - cropWidth) / width) * 100_000;
	expectNear(rect.r, cut, cropTolerance(width), "a:srcRect r");
	expect(rect.l, "a:srcRect l").toBe(0);
	expect(await problemAfter(tool, () => tool.run("picture.crop-position", { cropLeft: 0 }))).toBe(
		"Crop left and Crop top need text wrapping.",
	);
	const left = cropWidth + values.int(5, 50);
	expect(await problemAfter(tool, () => tool.run("picture.crop", { left }))).toBe(
		"The crop must leave at least 1 pt of the picture.",
	);
	expectSize(objectNamed(tool, "Picture 1"), { width: cropWidth, height });
	expectNear(pictureOf(tool).pictureWidth, width, TOLERANCE.length, "Picture width");
});

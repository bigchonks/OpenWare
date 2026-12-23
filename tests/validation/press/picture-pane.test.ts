import { expect, test } from "vitest";
import { expectDialog } from "../../harness/office/dialog.ts";
import {
	expectNear,
	fixture,
	objectNamed,
	type Press,
	problemAfter,
	random,
	saveDocx,
	selectObjects,
	TOLERANCE,
} from "./support.ts";
import {
	expectSize,
	makePicture,
	makeSvg,
	newWithPictures,
	openPicture,
	pictureOf,
	savedPicture,
	savePicture,
	srcRect,
} from "./support-media.ts";

/** What photo.jpg is as it is inserted, and after Email (96 ppi) at 360 x 270 pt. */
const PHOTO = { format: "jpeg", width: 1600, height: 1200 };
const EMAIL = { format: "jpeg", width: 480, height: 360 };

/** What Picture 1 and Picture 2 hold once saved. */
async function savedInfos(tool: Press) {
	const docx = await saveDocx(tool);
	return ["Picture 1", "Picture 2"].map((name) => savedPicture(docx, name).image.info);
}

test("press.picture-pane.follow", async () => {
	const values = random("press.picture-pane.follow");
	const [picture, svg] = [makePicture(values), makeSvg(values)];
	const transparency = values.int(1, 99);
	const tool = await newWithPictures(picture.file, svg.file);
	await selectObjects(tool, "Picture 1");
	await tool.run("picture.transparency", { transparency });
	await tool.run("picture.format-pane", { on: true });
	expect([tool.state().taskPane, tool.state().taskPaneTab]).toEqual(["Format Picture", "Picture"]);
	const expectPane = (name: string, shows: { transparency: number; width: number }) => {
		const pane = pictureOf(tool, name);
		expect(pane.transparency, `${name}'s Transparency`).toBe(shows.transparency);
		expectNear(pane.pictureWidth, shows.width, TOLERANCE.length, `${name}'s Picture width`);
		expectNear(pane.offsetX, 0, TOLERANCE.length, `${name}'s Offset X`);
	};
	expectPane("Picture 1", { transparency, width: picture.frame.width });
	await selectObjects(tool, "Picture 2");
	expect(tool.state().taskPane).toBe("Format Picture");
	expectPane("Picture 2", { transparency: 0, width: svg.frame.width });
	await tool.run("picture.format-pane", { on: false });
	expect(tool.state().taskPane).toBeNull();
});

test("press.picture-pane.fill", async () => {
	const values = random("press.picture-pane.fill");
	const accent = values.int(1, 6);
	const { tool, picture } = await openPicture(values);
	const [x, y] = [picture.frame.width / 4, picture.frame.height / 2];
	await tool.run("picture.set-transparent-colour", { x, y });
	await tool.run("picture.fill", { colour: `Accent ${accent}` });
	const { fill } = (await savePicture(tool)).object;
	expect(fill).toMatchObject({
		kind: "solid",
		colour: { kind: "scheme", value: `accent${accent}` },
	});
	await tool.run("picture.fill", { colour: "none" });
	expect((await savePicture(tool)).object.fill?.kind ?? "none").toBe("none");
});

test("press.picture-pane.email", async () => {
	const tool = await newWithPictures(fixture("photo.jpg"));
	await tool.run("object.size", { width: 360 });
	const problem = await problemAfter(tool, () =>
		tool.run("picture.compress", { resolution: "hd" }),
	);
	expect(problem).toBe("No picture has more than 320 ppi.");
	await tool.run("picture.compress", { resolution: "email" });
	expect((await savePicture(tool)).image.info).toEqual(EMAIL);
	expectSize(objectNamed(tool, "Picture 1"), { width: 360, height: 270 });
});

test("press.picture-pane.cropped", async () => {
	const tool = await newWithPictures(fixture("photo.jpg"));
	await tool.run("object.size", { width: 400 });
	await tool.run("picture.crop-mode", { on: true });
	await tool.run("picture.crop", { left: 200 });
	await tool.run("picture.crop-mode", { on: false });
	await tool.run("picture.compress");
	const { object, image } = await savePicture(tool);
	expect(image.info).toEqual({ format: "jpeg", width: 800, height: 1200 });
	expect(srcRect(object), "a:srcRect").toEqual({ l: 0, t: 0, r: 0, b: 0 });
	expectSize(objectNamed(tool, "Picture 1"), { width: 200, height: 300 });
});

test("press.picture-pane.all", async () => {
	const tool = await newWithPictures(fixture("photo.jpg"), fixture("photo.jpg"));
	for (const name of ["Picture 1", "Picture 2"]) {
		await selectObjects(tool, name);
		await tool.run("object.size", { width: 360 });
	}
	await tool.run("picture.compress", { resolution: "email", onlyThisPicture: true });
	expect(await savedInfos(tool)).toEqual([PHOTO, EMAIL]);
	await tool.run("picture.compress", { resolution: "email", onlyThisPicture: false });
	expect(await savedInfos(tool)).toEqual([EMAIL, EMAIL]);
});

test("press.picture-pane.settings", async () => {
	const { tool } = await openPicture(random("press.picture-pane.settings"));
	// The picture has 96 ppi, so Email is the only resolution but the default its dialog allows.
	await expectDialog(
		tool,
		"picture.compress",
		{ onlyThisPicture: true, deleteCroppedAreas: true, resolution: "default" },
		[{ onlyThisPicture: false }, { deleteCroppedAreas: false }, { resolution: "email" }],
	);
});

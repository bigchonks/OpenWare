import { expect, test } from "vitest";
import {
	descendants,
	expectFrame,
	expectNear,
	find,
	numberAt,
	objectNamed,
	openFile,
	openFixture,
	problemAfter,
	random,
	saveDocx,
	selectObjects,
	TOLERANCE,
	textIn,
} from "./support.ts";
import { arranged, EMU, expectAngle, expectDialog, flagged, pictured } from "./support-arrange.ts";

test("press.object-size.absolute", async () => {
	const values = random("press.object-size.absolute");
	const drawing = arranged(values);
	const { left, top } = drawing.frame("Rectangle 1");
	const [width, height] = [values.int(100, 300), values.int(60, 250)];
	const turn = values.int(5, 45);
	const tool = await openFile(drawing.file);
	await selectObjects(tool, "Rectangle 1");
	await tool.run("object.size", { width, height, rotation: -turn });
	const box = objectNamed(tool, "Rectangle 1");
	expectFrame(box, { left, top, width, height });
	expectNear(box.rotation, 360 - turn, 0.1, "the rotation");
	const saved = objectNamed(await saveDocx(tool), "Rectangle 1");
	expectFrame(saved, { width, height });
	expectAngle(saved.rotation, 360 - turn, 0.1, "the saved rot");
	const extent = find(saved.graphic, "wps:spPr/a:xfrm/a:ext");
	expectNear(numberAt(extent, "cx"), width * EMU, TOLERANCE.length * EMU, "a:ext cx");
	expectNear(numberAt(extent, "cy"), height * EMU, TOLERANCE.length * EMU, "a:ext cy");
});

test("press.object-size.lock", async () => {
	const values = random("press.object-size.lock");
	const drawing = arranged(values);
	const box = drawing.frame("Rectangle 1");
	const width = values.int(Math.ceil(box.width * 1.2), Math.floor(box.width * 2));
	const locked = { ...box, width, height: (box.height * width) / box.width };
	const tool = await openFile(drawing.file);
	await selectObjects(tool, "Rectangle 1");
	await tool.run("object.size", { lockAspectRatio: true, width });
	expectFrame(objectNamed(tool, "Rectangle 1"), locked);
	const saved = objectNamed(await saveDocx(tool), "Rectangle 1");
	const locks = ["a:graphicFrameLocks", "a:spLocks"].flatMap((name) =>
		descendants(saved.xml, name),
	);
	expect(
		locks.some((lock) => flagged(lock, "noChangeAspect")),
		"saved with noChangeAspect 1",
	).toBe(true);
	const tooWide = values.int(1585, 4000);
	expect(await problemAfter(tool, () => tool.run("object.size", { width: tooWide }))).toBe(
		"The size must be between 0 pt and 1584 pt.",
	);
	expectFrame(objectNamed(tool, "Rectangle 1"), locked);
});

test("press.object-size.scale", async () => {
	const values = random("press.object-size.scale");
	const made = pictured(values);
	const scale = values.int(20, 90);
	const scaled = { width: (made.width * scale) / 100, height: (made.height * scale) / 100 };
	const tool = await openFile(made.file);
	await selectObjects(tool, "Picture 1");
	for (const time of ["first", "second"]) {
		await tool.run("object.size", { scaleHeight: scale, scaleWidth: scale });
		const picture = objectNamed(tool, "Picture 1");
		expectFrame(picture, scaled);
		expect(picture.wrapping, `after the ${time}`).toBe("in-line");
	}
	expectFrame(objectNamed(await saveDocx(tool), "Picture 1"), scaled);
	await tool.run("object.size", { reset: true });
	expectFrame(objectNamed(tool, "Picture 1"), { width: made.width, height: made.height });
});

test("press.object-size.relative", async () => {
	const values = random("press.object-size.relative");
	const drawing = arranged(values);
	const { left, top, height } = drawing.frame("Rectangle 1");
	const percent = values.int(20, 80);
	const tool = await openFile(drawing.file);
	await selectObjects(tool, "Rectangle 1");
	await tool.run("object.size", { relativeWidth: percent, widthRelativeTo: "margin" });
	const between = (margins: number) => ((595.3 - 2 * margins) * percent) / 100;
	expectFrame(
		objectNamed(tool, "Rectangle 1"),
		{ left, top, width: between(72), height },
		TOLERANCE.about,
	);
	const saved = objectNamed(await saveDocx(tool), "Rectangle 1");
	const relative = descendants(saved.xml, "wp14:sizeRelH")[0];
	expect(relative?.attributes.relativeFrom).toBe("margin");
	const share = Number(textIn(find(relative, "wp14:pctWidth")).trim() || Number.NaN);
	expectNear(share, percent * 1000, 100, "wp14:pctWidth");
	await tool.run("layout.margins", { preset: "Narrow" });
	expectFrame(
		objectNamed(tool, "Rectangle 1"),
		{ left, top, width: between(36), height },
		TOLERANCE.about,
	);
});

test("press.object-size.settings", async () => {
	const command = "object.size";
	const tool = await openFixture("picture.docx");
	await selectObjects(tool, "Picture 1");
	await expectDialog(tool, command, {
		width: 300,
		height: 225,
		rotation: 0,
		scaleHeight: 100,
		scaleWidth: 100,
		lockAspectRatio: false,
		relativeToOriginal: true,
		heightRelativeTo: "page",
		widthRelativeTo: "page",
	});
	const changes = [
		{ rotation: 30 },
		{ scaleHeight: 50 },
		{ scaleWidth: 50 },
		{ lockAspectRatio: true },
		{ relativeToOriginal: false },
	];
	for (const change of changes) await expectDialog(tool, command, change, change);
	const drawing = await openFixture("shapes.docx");
	await selectObjects(drawing, "Rectangle 1");
	await expectDialog(drawing, command, { heightRelativeTo: "page", widthRelativeTo: "page" });
	const relative = [
		{ relativeHeight: 50, heightRelativeTo: "margin" },
		{ relativeWidth: 50, widthRelativeTo: "margin" },
	];
	for (const change of relative) await expectDialog(drawing, command, change, change);
});

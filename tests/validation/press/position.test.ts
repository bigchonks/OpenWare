import { expect, test } from "vitest";
import type { Random } from "../../harness/seed.ts";
import {
	expectFrame,
	expectSettings,
	find,
	makeChapters,
	newDocument,
	objectNamed,
	openFile,
	openFixture,
	problemAfter,
	random,
	saveDocx,
	selectObjects,
	TOLERANCE,
	textAt,
} from "./support.ts";
import {
	arranged,
	bottom,
	centre,
	drawFrame,
	expectAxis,
	expectDialog,
	flagged,
	MARGINS,
	moved,
	PAGE,
	pictured,
	right,
} from "./support-arrange.ts";

test("press.position.top-right", async () => {
	const made = pictured(random("press.position.top-right"));
	const { width, height } = made;
	const tool = await openFile(made.file);
	await selectObjects(tool, "Picture 1");
	await tool.run("arrange.position", { preset: "top-right" });
	const picture = objectNamed(tool, "Picture 1");
	expectFrame(picture, { left: right(MARGINS) - width, top: MARGINS.top, width, height });
	expect(picture.page).toBe(1);
	expect(picture.anchor).toEqual({ in: null, paragraph: 2, offset: null });
	const saved = objectNamed(await saveDocx(tool), "Picture 1");
	expect(find(saved.xml, "wp:wrapSquare")?.attributes.wrapText).toBe("bothSides");
	expectAxis(saved, "H", { from: "margin", align: "right" });
	expectAxis(saved, "V", { from: "margin", align: "top" });
	expect(saved.anchor.paragraph).toBe(2);
});

test("press.position.presets", async () => {
	const drawing = arranged(random("press.position.presets"));
	const { width, height } = drawing.frame("Rectangle 1");
	const middle = centre(PAGE);
	const tool = await openFile(drawing.file);
	const box = () => objectNamed(tool, "Rectangle 1");
	await selectObjects(tool, "Rectangle 1");
	await tool.run("arrange.position", { preset: "middle-centre" });
	expectFrame(box(), {
		...{ left: middle.x - width / 2, top: middle.y - height / 2 },
		...{ width, height },
	});
	expect(box().wrapping).toBe("square");
	await tool.run("arrange.position", { preset: "bottom-left" });
	expectFrame(box(), { left: MARGINS.left, top: bottom(MARGINS) - height, width, height });
	expect(box().wrapping).toBe("square");
	await tool.run("arrange.position", { preset: "in-line" });
	expect(box().wrapping).toBe("in-line");
	expect(box().anchor).toEqual({ in: null, paragraph: 1, offset: 0 });
	expect(textAt(tool, 1)).toBe(`\uFFFC${drawing.text}`);
	expect(objectNamed(await saveDocx(tool), "Rectangle 1").xml.name).toBe("wp:inline");
});

test("press.position.options", async () => {
	const values = random("press.position.options");
	const drawing = arranged(values);
	const { width, height } = drawing.frame("Rectangle 1");
	const percent = values.int(5, 60);
	const placed = {
		...{ left: (PAGE.width * percent) / 100, top: bottom(MARGINS) - height },
		...{ width, height },
	};
	const tool = await openFile(drawing.file);
	await selectObjects(tool, "Rectangle 1");
	await tool.run("arrange.position-options", {
		horizontal: "relative",
		horizontalPercent: percent,
		horizontalRelativeTo: "page",
		vertical: "alignment",
		verticalAlignment: "bottom",
		verticalRelativeTo: "margin",
	});
	expectFrame(objectNamed(tool, "Rectangle 1"), placed, TOLERANCE.about);
	const saved = objectNamed(await saveDocx(tool), "Rectangle 1");
	expectAxis(saved, "H", { from: "page", percent });
	expectAxis(saved, "V", { from: "margin", align: "bottom" });
	const horizontalPosition = values.int(1585, 4000);
	const problem = await problemAfter(tool, () =>
		tool.run("arrange.position-options", { horizontal: "absolute", horizontalPosition }),
	);
	expect(problem).toBe("The position must be between -1584 pt and 1584 pt.");
	expectFrame(objectNamed(tool, "Rectangle 1"), placed, TOLERANCE.about);
});

test("press.position.anchor", async () => {
	const values = random("press.position.anchor");
	const book = makeChapters(values);
	const page = values.int(1, 4);
	const [x, y] = [values.int(100, 450), values.int(480, 700)];
	const last = 4 * (page + 1);
	const tool = await openFile(book.file);
	await tool.run("shape.draw", { shape: "Rectangle", page, x, y });
	const box = () => objectNamed(tool, "Rectangle 1");
	const expectPlaced = (paragraph: number) => {
		expect(box().page).toBe(page + 1);
		expectFrame(box(), { left: x, top: y, width: 72, height: 72 });
		expect(box().anchor.paragraph).toBe(paragraph);
	};
	await selectObjects(tool, "Rectangle 1");
	const from = { x: x + 36, y: y + 36 };
	const to = { toPage: page + 1, toX: from.x, toY: from.y };
	await tool.run("object.drag", { page, ...from, ...to, alt: true });
	expectPlaced(last);
	await tool.run("object.move-anchor", { paragraph: last - 2 });
	expectPlaced(last - 2);
	await tool.run("arrange.position-options", { lockAnchor: true });
	const again = () => tool.run("object.move-anchor", { paragraph: last - 1 });
	expect(await problemAfter(tool, again)).toBe("The anchor of Rectangle 1 is locked.");
	const saved = objectNamed(await saveDocx(tool), "Rectangle 1");
	expect(saved.anchor.paragraph).toBe(last - 2);
	expect(flagged(saved.xml, "locked"), "saved with locked 1").toBe(true);
});

/** A top at least 200 pt down the page that leaves a frame's top, middle and bottom over 10 pt from the page's and the margins' edges and middle. */
function clearTop(values: Random, height: number): number {
	const guides = [PAGE.top, MARGINS.top, centre(PAGE).y, bottom(MARGINS), bottom(PAGE)];
	for (let tries = 0; tries < 10_000; tries++) {
		const top = values.int(200, Math.floor(PAGE.height - height));
		const lines = [top, top + height / 2, top + height];
		if (lines.every((line) => guides.every((guide) => Math.abs(line - guide) > 10))) return top;
	}
	throw new Error("There is no place clear of the guides");
}

test("press.position.guides", async () => {
	const values = random("press.position.guides");
	const drawn = {
		...{ left: values.int(80, 140), top: values.int(200, 260) },
		...{ width: values.int(100, 220), height: values.int(60, 180) },
	};
	const from = centre(drawn);
	const near = centre(PAGE).x + values.float(0.5, 3) * values.pick([-1, 1]);
	const top = clearTop(values, drawn.height);
	const drag = { ...from, toX: near, toY: from.y + top - drawn.top };
	const tool = await newDocument();
	const name = await drawFrame(tool, "Rectangle", drawn);
	await tool.run("object.drag", drag);
	expectFrame(objectNamed(tool, name), { ...drawn, left: centre(PAGE).x - drawn.width / 2, top });
	await tool.run("edit.undo");
	await tool.run("arrange.alignment-guides", { on: false });
	await selectObjects(tool, name);
	await tool.run("object.drag", drag);
	expectFrame(objectNamed(tool, name), moved(drawn, near - from.x, top - drawn.top));
});

test("press.position.settings", async () => {
	const tool = await openFixture("picture.docx");
	await selectObjects(tool, "Picture 1");
	await tool.run("arrange.wrap", { style: "square" });
	await expectSettings(tool, "press.position");
	await expectDialog(tool, "arrange.position-options", {
		horizontal: "absolute",
		horizontalPosition: 0,
		horizontalRelativeTo: "column",
		vertical: "absolute",
		verticalPosition: 0,
		verticalRelativeTo: "paragraph",
		moveWithText: true,
	});
});

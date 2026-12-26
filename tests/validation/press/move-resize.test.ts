import { expect, test } from "vitest";
import {
	expectFrame,
	objectNamed,
	objectNames,
	openFile,
	paragraphAt,
	random,
	saveDocx,
	selectObjects,
	textAt,
} from "./support.ts";
import {
	arranged,
	bottom,
	centre,
	expectAxis,
	expectDisabled,
	moved,
	movedTo,
	PAGE,
	pictured,
	right,
} from "./support-arrange.ts";

test("press.move-resize.drag", async () => {
	const values = random("press.move-resize.drag");
	const drawing = arranged(values);
	const box = drawing.frame("Rectangle 1");
	const to = {
		...box,
		left: movedTo(values, box.left, box.width, [10, PAGE.width - 10]),
		top: movedTo(values, box.top, box.height, [80, PAGE.height - 10]),
	};
	const [from, drop] = [centre(box), centre(to)];
	const tool = await openFile(drawing.file);
	await selectObjects(tool, "Rectangle 1");
	await tool.run("object.drag", { ...from, toX: drop.x, toY: drop.y, alt: true });
	const box1 = objectNamed(tool, "Rectangle 1");
	expectFrame(box1, to);
	expect(box1.wrapping).toBe("in-front");
	expect(box1.anchor).toEqual({ in: null, paragraph: 1, offset: null });
	const saved = objectNamed(await saveDocx(tool), "Rectangle 1");
	expect(saved.xml.name).toBe("wp:anchor");
	expectAxis(saved, "H", { from: "page", offset: to.left });
	expectAxis(saved, "V", { from: "page", offset: to.top });
});

test("press.move-resize.shift-ctrl", async () => {
	const values = random("press.move-resize.shift-ctrl");
	const drawing = arranged(values);
	const [box, oval] = [drawing.frame("Rectangle 1"), drawing.frame("Oval 2")];
	// Rectangle 1 stays clear of Oval 2's centre, where the next drag starts.
	const across = movedTo(values, box.left, box.width, [10, centre(oval).x - 10]) - box.left;
	const askew = values.int(1, Math.floor(Math.abs(across) / 2)) * values.pick([-1, 1]);
	const down = values.int(20, Math.floor(PAGE.height - 10 - bottom(oval)));
	const tool = await openFile(drawing.file);
	await selectObjects(tool, "Rectangle 1");
	const from = centre(box);
	await tool.run("object.drag", {
		...from,
		toX: from.x + across,
		toY: from.y + askew,
		shift: true,
		alt: true,
	});
	expectFrame(objectNamed(tool, "Rectangle 1"), moved(box, across, 0));
	const start = centre(oval);
	await tool.run("object.drag", {
		...start,
		toX: start.x,
		toY: start.y + down,
		ctrl: true,
		alt: true,
	});
	expectFrame(objectNamed(tool, "Oval 2"), oval);
	expectFrame(objectNamed(tool, "Oval 4"), moved(oval, 0, down));
	expect(tool.state().selection.objects).toEqual(["Oval 4"]);
	expect(objectNames(tool)).toEqual([...drawing.order, "Oval 4"]);
});

test("press.move-resize.keys", async () => {
	const drawing = arranged(random("press.move-resize.keys"));
	const box = drawing.frame("Rectangle 1");
	const tool = await openFile(drawing.file);
	await selectObjects(tool, "Rectangle 1");
	await tool.run("object.nudge", { direction: "right" });
	await tool.run("object.nudge", { direction: "right" });
	await tool.run("object.nudge", { direction: "down", fine: true });
	await tool.run("object.resize-key", { direction: "right" });
	await tool.run("object.resize-key", { direction: "up", fine: true });
	expectFrame(objectNamed(tool, "Rectangle 1"), {
		left: box.left + 18,
		top: box.top + 1,
		width: box.width + 9,
		height: box.height + 1,
	});
});

test("press.move-resize.handles", async () => {
	const values = random("press.move-resize.handles");
	const drawing = arranged(values);
	const box = drawing.frame("Rectangle 1");
	const [width, height] = [values.int(40, 450), values.int(40, 550)];
	const sized = { ...box, width, height };
	const passed = values.int(10, box.left - 10);
	const tool = await openFile(drawing.file);
	await selectObjects(tool, "Rectangle 1");
	await tool.run("object.resize", {
		handle: "bottom-right",
		toX: right(sized),
		toY: bottom(sized),
	});
	expectFrame(objectNamed(tool, "Rectangle 1"), sized);
	await tool.run("object.resize", { handle: "right", toX: passed, toY: centre(sized).y });
	const flipped = { ...sized, left: passed, width: box.left - passed };
	expectFrame(objectNamed(tool, "Rectangle 1"), flipped);
	const saved = objectNamed(await saveDocx(tool), "Rectangle 1");
	expect(saved.flipH, "saved with flipH").toBe(true);
	expectFrame(saved, { width: flipped.width, height: flipped.height });
	// The corner opposite a corner handle stays.
	const oval = drawing.frame("Oval 2");
	const [left, top] = [oval.left + values.int(5, 15), oval.top - values.int(5, 15)];
	await selectObjects(tool, "Oval 2");
	await tool.run("object.resize", { handle: "top-left", toX: left, toY: top });
	const kept = { width: right(oval) - left, height: bottom(oval) - top };
	expectFrame(objectNamed(tool, "Oval 2"), { left, top, ...kept });
});

test("press.move-resize.handle-modifiers", async () => {
	const values = random("press.move-resize.handle-modifiers");
	const drawing = arranged(values);
	const [box, oval] = [drawing.frame("Rectangle 1"), drawing.frame("Oval 2")];
	const larger = values.float(1.3, 2);
	const [across, down] = values.shuffle([larger, values.float(1.05, larger - 0.1)]);
	const out = values.int(10, 50);
	const tool = await openFile(drawing.file);
	await selectObjects(tool, "Rectangle 1");
	await tool.run("object.resize", {
		handle: "bottom-right",
		toX: box.left + box.width * (across ?? 1),
		toY: box.top + box.height * (down ?? 1),
		shift: true,
	});
	expectFrame(objectNamed(tool, "Rectangle 1"), {
		...box,
		width: box.width * larger,
		height: box.height * larger,
	});
	await selectObjects(tool, "Oval 2");
	await tool.run("object.resize", {
		handle: "right",
		toX: right(oval) + out,
		toY: centre(oval).y,
		ctrl: true,
	});
	expectFrame(objectNamed(tool, "Oval 2"), {
		...oval,
		left: oval.left - out,
		width: oval.width + 2 * out,
	});
});

test("press.move-resize.in-line", async () => {
	const made = pictured(random("press.move-resize.in-line"));
	const { width, height } = made;
	const tool = await openFile(made.file);
	await selectObjects(tool, "Picture 1");
	await tool.run("object.drag", { x: 72 + width / 2, y: 100 + height / 2, toX: 73, toY: 80 });
	expect(textAt(tool, 1)).toBe(`\uFFFC${made.before}`);
	expect(textAt(tool, 2)).toBe("");
	expect(textAt(tool, 3)).toBe(made.after);
	const picture = objectNamed(tool, "Picture 1");
	expect(picture.wrapping).toBe("in-line");
	expect(picture.anchor).toEqual({ in: null, paragraph: 1, offset: 0 });
	expectFrame(picture, { width, height });
	expectDisabled(tool, "object.nudge");
	const docx = await saveDocx(tool);
	expect(objectNamed(docx, "Picture 1").xml.name).toBe("wp:inline");
	expectFrame(objectNamed(docx, "Picture 1"), { width, height });
	expect(paragraphAt(docx, 2).runs).toEqual([]);
});

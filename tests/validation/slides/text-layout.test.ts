import { expect, test } from "vitest";
import {
	expectNear,
	findAll,
	numberAt,
	objectNamed,
	problemAfter,
	selectObjects,
	TOLERANCE,
} from "./support.ts";
import {
	boxOf,
	editAt,
	inBody,
	inParagraph,
	nth,
	openMade,
	paragraphsIn,
	savedShape,
} from "./support-text.ts";

const EMU = 12_700;

test("slides.text-layout.two-columns", async () => {
	const { values, tool } = await openMade("slides.text-layout.two-columns");
	const number = values.pick([2, 3]);
	await selectObjects(tool, 1, "Title 1");
	await tool.run("text.columns", { number });
	expect(numberAt(inBody(await savedShape(tool, 1, "Title 1")), "numCol")).toBe(number);
});

test("slides.text-layout.columns-dialog", async () => {
	const { values, deck, tool } = await openMade("slides.text-layout.columns-dialog");
	const box = boxOf(deck);
	const [number, spacing] = [values.int(2, 16), values.int(1, 72)];
	const columns = async () => {
		const body = inBody(await savedShape(tool, 3, box.name));
		return [numberAt(body, "numCol"), numberAt(body, "spcCol")];
	};
	await selectObjects(tool, 3, box.name);
	await tool.run("text.columns", { number, spacing });
	expect(await columns()).toEqual([number, spacing * EMU]);
	const wrong = values.int(17, 99);
	const problem = await problemAfter(tool, () => tool.run("text.columns", { number: wrong }));
	expect(problem).toContain("Number");
	expect(problem).toContain("1");
	expect(problem).toContain("16");
	expect(await columns()).toEqual([number, spacing * EMU]);
});

test("slides.text-layout.direction", async () => {
	const { tool } = await openMade("slides.text-layout.direction");
	const vert = async () => inBody(await savedShape(tool, 1, "Title 1"))?.attributes.vert;
	await selectObjects(tool, 1, "Title 1");
	await tool.run("text.direction", { direction: "rotate-90" });
	expect(await vert()).toBe("vert");
	await tool.run("text.direction", { direction: "stacked" });
	expect(await vert()).toBe("wordArtVert");
	await tool.run("text.direction", { direction: "horizontal" });
	expect([undefined, "horz"]).toContain(await vert());
});

test("slides.text-layout.autofit", async () => {
	const { deck, tool } = await openMade("slides.text-layout.autofit");
	const box = boxOf(deck);
	await selectObjects(tool, 3, box.name);
	await tool.run("text.autofit", { mode: "resize-shape" });
	expect((await savedShape(tool, 3, box.name)).text?.autofit).toBe("shape");
	const fitted = objectNamed(tool, box.name, 3);
	expect(fitted.height).toBeLessThan(box.height);
	expectNear(fitted.width, box.width, TOLERANCE.length, "width");
	expectNear(fitted.top, box.top, TOLERANCE.length, "top");
	await tool.run("text.autofit", { mode: "shrink-on-overflow" });
	expect((await savedShape(tool, 3, box.name)).text?.autofit).toBe("normal");
});

test("slides.text-layout.margins-wrap", async () => {
	const { values, deck, tool } = await openMade("slides.text-layout.margins-wrap");
	const box = boxOf(deck);
	const margins = {
		left: values.int(0, 20),
		right: values.int(0, 20),
		top: values.int(0, 20),
		bottom: values.int(0, 20),
	};
	await selectObjects(tool, 3, box.name);
	const shown = objectNamed(tool, box.name, 3).text?.margins;
	const defaults = { left: 7.2, right: 7.2, top: 3.6, bottom: 3.6 };
	for (const side of ["left", "right", "top", "bottom"] as const) {
		expectNear(shown?.[side], defaults[side], TOLERANCE.length, `${side} margin`);
	}
	await tool.run("text.margins", margins);
	await tool.run("text.wrap", { on: false });
	const body = inBody(await savedShape(tool, 3, box.name));
	const insets = ["lIns", "rIns", "tIns", "bIns"].map((name) => numberAt(body, name));
	expect(insets).toEqual(
		[margins.left, margins.right, margins.top, margins.bottom].map((side) => side * EMU),
	);
	expect(body?.attributes.wrap).toBe("none");
});

test("slides.text-layout.tabs", async () => {
	const { values, deck, tool } = await openMade("slides.text-layout.tabs");
	const box = boxOf(deck);
	const position = values.int(20, 200);
	const defaultStops = values.int(12, 96);
	await editAt(tool, 3, box.name, values.int(0, box.text.length));
	await tool.run("format.tabs", { stops: [{ position, alignment: "Right" }], defaultStops });
	const paragraph = nth(paragraphsIn(await savedShape(tool, 3, box.name)), 0, "paragraph");
	const stops = findAll(inParagraph(paragraph), "a:tabLst/a:tab").map((stop) => [
		numberAt(stop, "pos"),
		stop.attributes.algn,
	]);
	expect(stops).toEqual([[position * EMU, "r"]]);
	expect(numberAt(inParagraph(paragraph), "defTabSz")).toBe(defaultStops * EMU);
});

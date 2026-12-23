import { expect, test } from "vitest";
import {
	descendants,
	makeDeck,
	objectNames,
	openFile,
	openFixture,
	random,
	type Slides,
	savePptx,
	selectObjects,
	shapeNamed,
	slideAt,
	textOf,
	word,
	writePptx,
} from "./support.ts";
import {
	boxAndCircle,
	checkAccessibility,
	issuesOf,
	orderedDeck,
	remade,
} from "./support-review.ts";

const GOOD = "Accessibility: Good to go";
const INVESTIGATE = "Accessibility: Investigate";

/** The title placeholder of the slide at `position`; throws when it has none. */
function titleOf(tool: Slides, position: number) {
	const title = slideAt(tool, position).objects.find((object) =>
		["title", "ctrTitle"].includes(object.placeholder ?? ""),
	);
	if (title === undefined) throw new Error(`Slide ${position} has no title placeholder`);
	return title;
}

test("slides.accessibility.deck", async () => {
	const deck = orderedDeck(random("slides.accessibility.deck"));
	const [, circle] = boxAndCircle(deck);
	const tool = await openFile(deck.file);
	expect(await checkAccessibility(tool)).toEqual([
		{ kind: "Missing alternative text", severity: "Error", slide: 3, object: circle.name },
	]);
	expect(tool.state().accessibility).toBe(INVESTIGATE);
});

test("slides.accessibility.title", async () => {
	const values = random("slides.accessibility.title");
	const [overview, summary] = [word(values), word(values)];
	const file = {
		name: `${word(values, [overview, summary]).toLowerCase()}.pptx`,
		bytes: writePptx({ slides: [{ layout: "Blank" }, { layout: "Blank" }] }),
	};
	const tool = await openFile(file);
	const missing = { kind: "Missing slide title", severity: "Error", object: null };
	expect(await checkAccessibility(tool)).toEqual([
		{ ...missing, slide: 1 },
		{ ...missing, slide: 2 },
	]);
	await tool.run("slide.select", { slide: 1 });
	await tool.run("review.add-slide-title");
	await tool.run("text.type", { text: overview });
	await tool.run("slide.select", { slide: 2 });
	await tool.run("review.add-hidden-slide-title");
	await tool.run("text.type", { text: summary });
	const [inside, above] = [titleOf(tool, 1), titleOf(tool, 2)];
	expect(textOf(inside)).toBe(overview);
	expect(inside.left).toBeGreaterThanOrEqual(0);
	expect(inside.top).toBeGreaterThanOrEqual(0);
	expect(inside.left + inside.width).toBeLessThanOrEqual(960);
	expect(inside.top + inside.height).toBeLessThanOrEqual(540);
	expect(textOf(above)).toBe(summary);
	expect(above.top + above.height, "the hidden title's bottom edge").toBeLessThanOrEqual(0);
	expect(await checkAccessibility(tool)).toEqual([]);
	expect(tool.state().accessibility).toBe(GOOD);
});

test("slides.accessibility.duplicate-title", async () => {
	const made = orderedDeck(random("slides.accessibility.duplicate-title"));
	const [first, ...rest] = made.spec.slides;
	const deck =
		first === undefined ? made : remade(made, { ...made.spec, slides: [first, first, ...rest] });
	const [, circle] = boxAndCircle(deck);
	const tool = await openFile(deck.file);
	const issues = await checkAccessibility(tool);
	expect(issues).toContainEqual({
		kind: "Missing alternative text",
		severity: "Error",
		slide: 4,
		object: circle.name,
	});
	const duplicates = issues.filter((issue) => issue.kind === "Duplicate slide title");
	expect(duplicates).toEqual([
		{ kind: "Duplicate slide title", severity: "Warning", slide: 1, object: null },
		{ kind: "Duplicate slide title", severity: "Warning", slide: 2, object: null },
	]);
});

test("slides.accessibility.contrast", async () => {
	const deck = makeDeck(random("slides.accessibility.contrast"));
	const [box] = boxAndCircle(deck);
	const contrast = {
		kind: "Hard-to-read text contrast",
		severity: "Warning",
		slide: 3,
		object: box.name,
	};
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("text.font-colour", { colour: "#2563EB" });
	const before = await checkAccessibility(tool);
	expect(before.filter((issue) => issue.kind === contrast.kind)).toEqual([contrast]);
	await tool.run("text.font-colour", { colour: "#FFFFFF" });
	const after = issuesOf(await tool.run("review.recheck"));
	expect(after.filter((issue) => issue.kind === contrast.kind)).toEqual([]);
});

test("slides.accessibility.reading-order", async () => {
	const deck = orderedDeck(random("slides.accessibility.reading-order"));
	const [upper, lower] = deck.shapes;
	if (upper === undefined || lower === undefined) throw new Error("The deck has two shapes");
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, lower.name);
	await tool.run("arrange.send-to-back");
	const tips = (await checkAccessibility(tool)).filter((issue) => issue.severity === "Tip");
	expect(tips).toEqual([{ kind: "Check reading order", severity: "Tip", slide: 3, object: null }]);
	await tool.run("review.reading-order-pane", { on: true });
	expect(tool.state().taskPane).toBe("Reading Order");
	expect(objectNames(slideAt(tool, 3))).toEqual([lower.name, "Title 1", upper.name]);
	await tool.run("review.reading-order-down");
	await tool.run("review.reading-order-down");
	expect(objectNames(slideAt(tool, 3))).toEqual(["Title 1", upper.name, lower.name]);
	const kinds = (await checkAccessibility(tool)).map((issue) => issue.kind);
	expect(kinds).not.toContain("Check reading order");
});

test("slides.accessibility.table-header", async () => {
	const tool = await openFixture("blank.pptx");
	await tool.run("table.insert", { columns: 3, rows: 3 });
	await tool.run("table.header-row", { on: false });
	const table = slideAt(tool, 1).objects.find((object) => object.kind === "table");
	if (table === undefined) throw new Error("No table was inserted");
	const title = { kind: "Missing slide title", severity: "Error", slide: 1, object: null };
	const header = { kind: "Missing table header", severity: "Error", slide: 1, object: table.name };
	const before = await checkAccessibility(tool);
	expect(before).toHaveLength(2);
	expect(before).toEqual(expect.arrayContaining([header, title]));
	await tool.run("object.select", { objects: [table.name] });
	await tool.run("table.header-row", { on: true });
	expect(await checkAccessibility(tool)).toEqual([title]);
	const slide = (await savePptx(tool)).slides[0];
	if (slide === undefined) throw new Error("The saved presentation has no slide 1");
	const tablePr = descendants(shapeNamed(slide, table.name).xml, "a:tblPr")[0];
	expect(tablePr?.attributes.firstRow, "a:tblPr's firstRow").toMatch(/^(1|true)$/);
});

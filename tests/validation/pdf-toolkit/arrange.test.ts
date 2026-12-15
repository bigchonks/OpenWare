import { expect, test } from "vitest";
import {
	linesOf,
	makeDocument,
	numbers,
	openDocument,
	pageNames,
	random,
	savePdf,
	selectPages,
	texts,
	tilesOf,
} from "./support.ts";

/** The page numbers in `order` after the pages at `positions` move before or after the page at `to`, keeping their order. */
function moved(
	order: number[],
	positions: number[],
	to: number,
	side: "before" | "after",
): number[] {
	const moving = positions.map((position) => order[position - 1] as number);
	const target = order[to - 1] as number;
	const rest = order.filter((page) => !moving.includes(page));
	const at = rest.indexOf(target) + (side === "after" ? 1 : 0);
	return [...rest.slice(0, at), ...moving, ...rest.slice(at)];
}

test("pdf.arrange.drag", async () => {
	const values = random("pdf.arrange.drag");
	const document = makeDocument(values);
	const from = values.int(2, document.pages);
	const to = values.int(1, from - 1);
	const tool = await openDocument(document);
	await tool.run("pages.move", { from, to, side: "before" });
	const order = moved(numbers(document.pages), [from], to, "before");
	expect(pageNames(tool)).toEqual(tilesOf(document, ...order));
	expect(texts(await savePdf(tool))).toEqual(linesOf(document, ...order));
});

test("pdf.arrange.selection", async () => {
	const values = random("pdf.arrange.selection");
	const document = makeDocument(values, { pages: values.int(4, 6) });
	const [first, second, target = 1] = values.shuffle(numbers(document.pages));
	const selected = [first as number, second as number].sort((a, b) => a - b);
	const side = values.pick(["before", "after"] as const);
	const tool = await openDocument(document);
	await selectPages(tool, ...selected);
	await tool.run("pages.move", { from: selected[0], to: target, side });
	const order = moved(numbers(document.pages), selected, target, side);
	expect(pageNames(tool)).toEqual(tilesOf(document, ...order));
	expect(texts(await savePdf(tool))).toEqual(linesOf(document, ...order));
});

test("pdf.arrange.keyboard", async () => {
	const values = random("pdf.arrange.keyboard");
	const document = makeDocument(values);
	const focused = values.int(1, document.pages - 1);
	const presses = values.int(1, document.pages - focused);
	const tool = await openDocument(document);
	await tool.run("pages.focus", { position: focused });
	for (let i = 0; i < presses; i++) await tool.run("pages.move-later");
	const order = moved(numbers(document.pages), [focused], focused + presses, "after");
	expect(pageNames(tool)).toEqual(tilesOf(document, ...order));
	const now = tool.state().focused;
	expect(now === null ? null : pageNames(tool)[now - 1]).toBe(tilesOf(document, focused)[0]);
	expect(texts(await savePdf(tool))).toEqual(linesOf(document, ...order));
});

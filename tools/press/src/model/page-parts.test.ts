import { expect, test } from "vitest";
import { createSession } from "../headless.ts";
import { pageParts } from "./page-parts.ts";
import { currentLayout } from "./state.ts";

test("The parts of a page are in the order of its text, a table's lines in its cells", async () => {
	const session = await createSession();
	await session.run("text.type", { text: "Above\nBelow" });
	await session.run("text.place", { paragraph: 2 });
	await session.run("table.insert", { columns: 2, rows: 1 });
	await session.run("text.type", { text: "One\nTwo" });
	const [page] = currentLayout().pages;
	const parts = page === undefined ? [] : pageParts(page);
	expect(parts.map(({ line }) => line?.box.block.number)).toEqual([1, undefined, 2]);
	expect(parts[1]?.table?.cells.map(({ lines }) => lines.length)).toEqual([2, 1]);
});

import { expect, test } from "vitest";
import {
	alpha,
	alphaTiles,
	emptyToolkit,
	fixture,
	openPdf,
	pageNames,
	problemAfter,
	savePdf,
	texts,
} from "./support.ts";

test("pdf.workspace.open", async () => {
	const tool = await emptyToolkit();
	await tool.open([fixture("alpha.pdf")]);
	expect(pageNames(tool)).toEqual(alphaTiles(1, 2, 3));
	expect(tool.state().selected).toEqual([]);
	expect(tool.state().name).toBe("alpha.pdf");
});

test("pdf.workspace.start", async () => {
	const tool = await emptyToolkit();
	await tool.open([fixture("gamma.pdf")]);
	expect(pageNames(tool)).toEqual(["gamma.pdf page 1"]);
	expect(tool.state().name).toBe("gamma.pdf");
});

test("pdf.workspace.save", async () => {
	const tool = await openPdf();
	expect(texts(await savePdf(tool))).toEqual(alpha(1, 2, 3));
});

test("pdf.workspace.select", async () => {
	const tool = await openPdf();
	await tool.run("pages.select", { position: 1 });
	await tool.run("pages.select", { position: 3, mode: "range" });
	await tool.run("pages.select", { position: 2, mode: "toggle" });
	expect(tool.state().selected).toEqual([1, 3]);
});

test("pdf.workspace.select-all", async () => {
	const tool = await openPdf();
	await tool.run("pages.select", { position: 1 });
	await tool.run("pages.select-all");
	expect(tool.state().selected).toEqual([1, 2, 3]);
});

test("pdf.workspace.invalid", async () => {
	const tool = await openPdf();
	const problem = await problemAfter(tool, () => tool.open([fixture("notes.txt")]));
	expect(problem).toContain("notes.txt");
	expect(pageNames(tool)).toEqual(alphaTiles(1, 2, 3));
	expect(tool.state().name).toBe("alpha.pdf");
});

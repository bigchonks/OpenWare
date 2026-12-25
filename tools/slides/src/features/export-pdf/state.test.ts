// @vitest-environment node
import { PDFDocument } from "pdf-lib";
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { documentPackage, hasUnsavedChanges } from "../../model/document.ts";
import {
	cancelExportPdf,
	type ExportHost,
	exportProblem,
	exportProgress,
	exportSettings,
	isExportOpen,
	openExportPdf,
	submitExportPdf,
} from "./state.ts";

let session = createSession();

/** An Openware whose files.save takes every file, with the names it was given. */
function host() {
	const names: string[] = [];
	const files = {
		save: async ({ name }: { name: string }) => {
			names.push(name);
			return true;
		},
	};
	return { names, session, openware: { files } as unknown as ExportHost["openware"] };
}

async function exported(options = {}) {
	const { name, bytes } = await session.save({ format: "pdf", ...options });
	const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
	return { name, pdf, count: pdf.getPageCount() };
}

beforeEach(async () => {
	session = createSession();
	await session.run("file.new");
	await session.run("slide.new");
	await session.run("slide.new");
	await session.run("slide.select", { slide: 2 });
	await session.run("slide.hide");
});

describe("exporting to PDF", () => {
	it("leaves the presentation as it is and as unsaved as before", async () => {
		const before = documentPackage();
		expect((await exported()).name).toMatch(/^Presentation\d+\.pdf$/);
		expect(documentPackage()).toBe(before);
		expect(hasUnsavedChanges()).toBe(true);
	});

	it("holds the slides of the range, hidden ones only when asked to or when chosen themselves", async () => {
		expect((await exported()).count).toBe(2);
		expect((await exported({ hidden: true })).count).toBe(3);
		expect((await exported({ range: "slides", from: 2 })).count).toBe(1);
		expect((await exported({ range: "current" })).count).toBe(1);
		expect((await exported({ range: "selection" })).count).toBe(1);
		await expect(exported({ range: "slides", from: 2, to: 2 })).rejects.toThrow(
			"There are no slides to export.",
		);
	});

	it("shares slides out over the pages of handouts", async () => {
		const count = async (perPage: number, order: string) =>
			(await exported({ what: "handouts", hidden: true, perPage, order })).count;
		expect(await count(1, "horizontal")).toBe(3);
		expect(await count(2, "vertical")).toBe(2);
		expect(await count(9, "vertical")).toBe(1);
	});

	it("is tagged unless it is asked not to be", async () => {
		const isTagged = async (options: object) =>
			(await exported(options)).pdf.catalog.toString().includes("StructTreeRoot");
		expect(await isTagged({})).toBe(true);
		expect(await isTagged({ tags: false })).toBe(false);
	});

	it.each([
		{ range: "some" },
		{ from: 0 },
		{ range: "slides", from: 3, to: 2 },
		{ to: 1e9 },
		{ perPage: 5 },
		{ what: "everything" },
		{ order: 1 },
		{ frame: "yes" },
		{ name: "a/b" },
	])("answers %o with a problem", async (options) => {
		await expect(exported(options)).rejects.toThrow();
	});
});

describe("the Export to PDF dialog", () => {
	it("saves the PDF under the name it holds, and closes", async () => {
		openExportPdf();
		const tool = host();
		await submitExportPdf(tool, { ...exportSettings(), name: "Talk.pdf" });
		expect(tool.names).toEqual(["Talk.pdf"]);
		expect(isExportOpen()).toBe(false);
	});

	it("stays open with the problem of its settings", async () => {
		openExportPdf();
		const tool = host();
		await submitExportPdf(tool, { ...exportSettings(), range: "slides", to: Number.NaN });
		expect(tool.names).toEqual([]);
		expect(isExportOpen()).toBe(true);
		expect(exportProblem()).toBe("To must be a whole number.");
	});

	it("shows how far it is, and saves nothing once it is cancelled", async () => {
		openExportPdf();
		const tool = host();
		const exporting = submitExportPdf(tool, exportSettings());
		await expect.poll(exportProgress).toEqual({ drawn: 0, total: 2 });
		cancelExportPdf();
		await exporting;
		expect(tool.names).toEqual([]);
		expect([isExportOpen(), exportProgress(), exportProblem()]).toEqual([false, null, null]);
	});
});

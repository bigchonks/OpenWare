import { fireEvent, render, screen } from "@solidjs/testing-library";
import { createFakePlatform, fakeFile } from "@suite/tool-sdk/testing";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { MergePanel } from "./merge-panel.tsx";

async function pdfWide(width: number): Promise<Uint8Array> {
	const document = await PDFDocument.create();
	document.addPage([width, 100]);
	return document.save();
}

async function addThree() {
	const platform = createFakePlatform();
	platform.queueFiles(
		fakeFile("alpha.pdf", await pdfWide(100)),
		fakeFile("beta.pdf", await pdfWide(200)),
		fakeFile("gamma.pdf", await pdfWide(300)),
	);
	render(() => <MergePanel suite={platform.suite} />);
	fireEvent.click(screen.getByRole("button", { name: "Add PDFs" }));
	await screen.findByText("gamma.pdf, 1 page");
	return platform;
}

function rowNames(): string[] {
	return screen.getAllByRole("listitem").map((row) => row.textContent ?? "");
}

async function savedWidths(platform: ReturnType<typeof createFakePlatform>): Promise<number[]> {
	fireEvent.click(screen.getByRole("button", { name: "Merge" }));
	await expect.poll(() => platform.saved.length).toBe(1);
	const merged = await PDFDocument.load(platform.saved[0]?.data ?? new ArrayBuffer(0));
	return merged.getPages().map((page) => page.getWidth());
}

describe("MergePanel", () => {
	it("names files that are not PDFs and keeps the readable ones", async () => {
		const platform = createFakePlatform();
		platform.queueFiles(
			fakeFile("alpha.pdf", await pdfWide(100)),
			fakeFile("notes.txt", new TextEncoder().encode("not a pdf")),
		);
		render(() => <MergePanel suite={platform.suite} />);
		fireEvent.click(screen.getByRole("button", { name: "Add PDFs" }));
		expect((await screen.findByRole("alert")).textContent).toContain("notes.txt");
		expect(rowNames()).toEqual(["alpha.pdf, 1 page"]);
	});

	it("starts empty with merging turned off", () => {
		const platform = createFakePlatform();
		render(() => <MergePanel suite={platform.suite} />);
		expect(screen.getByText("No files added yet.")).toBeTruthy();
		expect(screen.getByRole("button", { name: "Merge" }).hasAttribute("disabled")).toBe(true);
	});

	it("merges files in the order the user sets", async () => {
		const platform = await addThree();
		fireEvent.click(screen.getByRole("button", { name: "Move gamma.pdf up" }));
		fireEvent.click(screen.getByRole("button", { name: "Move gamma.pdf up" }));
		expect(rowNames()).toEqual(["gamma.pdf, 1 page", "alpha.pdf, 1 page", "beta.pdf, 1 page"]);
		expect(await savedWidths(platform)).toEqual([300, 100, 200]);
	});

	it("leaves removed files out of the merge", async () => {
		const platform = await addThree();
		fireEvent.click(screen.getByRole("button", { name: "Remove beta.pdf" }));
		expect(rowNames()).toEqual(["alpha.pdf, 1 page", "gamma.pdf, 1 page"]);
		expect(await savedWidths(platform)).toEqual([100, 300]);
	});
});

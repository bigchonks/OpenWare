import { fireEvent, render, screen } from "@solidjs/testing-library";
import { createFakePlatform, fakeFile } from "@suite/tool-sdk/testing";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { SplitPanel } from "./split-panel.tsx";

async function threePages(): Promise<Uint8Array> {
	const document = await PDFDocument.create();
	for (const width of [10, 20, 30]) document.addPage([width, 50]);
	return document.save();
}

async function openThree() {
	const platform = createFakePlatform();
	platform.queueFiles(fakeFile("alpha.pdf", await threePages()));
	render(() => <SplitPanel suite={platform.suite} />);
	fireEvent.click(screen.getByRole("button", { name: "Choose PDF to split" }));
	await screen.findByText("alpha.pdf, 3 pages");
	return platform;
}

describe("SplitPanel", () => {
	it("saves the chosen pages as a new PDF", async () => {
		const platform = await openThree();
		fireEvent.input(screen.getByLabelText("Pages to extract"), { target: { value: "1,3" } });
		fireEvent.click(screen.getByRole("button", { name: "Extract" }));
		await expect.poll(() => platform.saved.length).toBe(1);
		const saved = await PDFDocument.load(platform.saved[0]?.data ?? new ArrayBuffer(0));
		expect(saved.getPages().map((page) => page.getWidth())).toEqual([10, 30]);
		expect(platform.saved[0]?.name).toBe("alpha-pages.pdf");
	});

	it("explains a list it cannot use instead of saving", async () => {
		const platform = await openThree();
		fireEvent.input(screen.getByLabelText("Pages to extract"), { target: { value: "5" } });
		fireEvent.click(screen.getByRole("button", { name: "Extract" }));
		expect((await screen.findByRole("status")).textContent).toContain("between 1 and 3");
		expect(platform.saved).toEqual([]);
	});
});

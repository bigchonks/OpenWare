import { fireEvent, render, screen } from "@solidjs/testing-library";
import { createFakePlatform, fakeFile } from "@suite/tool-sdk/testing";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { RotatePanel } from "./rotate-panel.tsx";

async function openPages(count: number) {
	const document = await PDFDocument.create();
	for (let index = 0; index < count; index++) document.addPage();
	const platform = createFakePlatform();
	platform.queueFiles(fakeFile("alpha.pdf", await document.save()));
	render(() => <RotatePanel suite={platform.suite} />);
	fireEvent.click(screen.getByRole("button", { name: "Choose PDF to rotate" }));
	await screen.findByRole("checkbox", { name: `Page ${count}` });
	return platform;
}

async function savedAngles(platform: ReturnType<typeof createFakePlatform>): Promise<number[]> {
	fireEvent.click(screen.getByRole("button", { name: "Rotate and save" }));
	await expect.poll(() => platform.saved.length).toBe(1);
	const saved = await PDFDocument.load(platform.saved[0]?.data ?? new ArrayBuffer(0));
	return saved.getPages().map((page) => page.getRotation().angle);
}

describe("RotatePanel", () => {
	it("rotates every page clockwise by default", async () => {
		expect(await savedAngles(await openPages(3))).toEqual([90, 90, 90]);
	});

	it("rotates only the pages left checked, by the chosen angle", async () => {
		const platform = await openPages(3);
		fireEvent.click(screen.getByRole("checkbox", { name: "Page 1" }));
		fireEvent.change(screen.getByLabelText("Angle"), { target: { value: "180" } });
		expect(await savedAngles(platform)).toEqual([0, 180, 180]);
	});
});

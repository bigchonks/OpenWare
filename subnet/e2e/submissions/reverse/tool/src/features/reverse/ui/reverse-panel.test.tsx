import { fireEvent, render, screen } from "@solidjs/testing-library";
import { createFakePlatform, fakeFile } from "@suite/tool-sdk/testing";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { ReversePanel } from "./reverse-panel.tsx";

describe("ReversePanel", () => {
	it("saves the chosen PDF with its pages reversed", async () => {
		const document = await PDFDocument.create();
		for (const height of [100, 200]) document.addPage([50, height]);
		const platform = createFakePlatform();
		platform.queueFiles(fakeFile("beta.pdf", await document.save()));
		render(() => <ReversePanel suite={platform.suite} />);
		fireEvent.click(screen.getByRole("button", { name: "Choose PDF to reverse" }));
		fireEvent.click(await screen.findByRole("button", { name: "Reverse beta.pdf and save" }));
		await expect.poll(() => platform.saved.length).toBe(1);
		const saved = await PDFDocument.load(platform.saved[0]?.data ?? new ArrayBuffer(0));
		expect(saved.getPages().map((page) => page.getHeight())).toEqual([200, 100]);
	});

	it("says when the file cannot be read", async () => {
		const platform = createFakePlatform();
		platform.queueFiles(fakeFile("notes.txt", new TextEncoder().encode("plain")));
		render(() => <ReversePanel suite={platform.suite} />);
		fireEvent.click(screen.getByRole("button", { name: "Choose PDF to reverse" }));
		fireEvent.click(await screen.findByRole("button", { name: "Reverse notes.txt and save" }));
		expect(await screen.findByText("notes.txt is not a readable PDF.")).toBeTruthy();
		expect(platform.saved).toEqual([]);
	});
});

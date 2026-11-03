import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { createFakePlatform, fakeFile } from "@suite/tool-sdk/testing";
import { describe, expect, it } from "vitest";
import { InspectPanel } from "./inspect-panel.tsx";

describe("InspectPanel", () => {
	it("inspects opened files and keeps the history in scratch storage", async () => {
		const platform = createFakePlatform({ telemetryEvents: ["file_inspected", "report_saved"] });
		platform.queueFiles(fakeFile("wiki.txt", "Wikipedia", "text/plain"));
		render(() => <InspectPanel suite={platform.suite} />);

		fireEvent.click(screen.getByRole("button", { name: "Open files" }));
		expect(await screen.findByText("11e60398")).toBeTruthy();
		await waitFor(() =>
			expect(platform.events).toEqual([{ name: "file_inspected", props: { count: 1 } }]),
		);
		expect(platform.scratch.has("inspect/history.json")).toBe(true);
		expect(platform.toasts).toEqual([{ message: "Inspected 1 file", kind: "success" }]);

		fireEvent.click(screen.getByRole("button", { name: "Save report" }));
		await waitFor(() => expect(platform.saved).toHaveLength(1));
		expect(new TextDecoder().decode(platform.saved[0]?.data)).toContain("11e60398  9  wiki.txt");
	});

	it("restores history and clears it after confirmation", async () => {
		const platform = createFakePlatform();
		const history = JSON.stringify([{ name: "old.bin", size: 2048, checksum: "abcdef01" }]);
		platform.scratch.set("inspect/history.json", new TextEncoder().encode(history).buffer);
		render(() => <InspectPanel suite={platform.suite} />);

		expect(await screen.findByText("old.bin")).toBeTruthy();
		expect(screen.getByText("2.0 KB")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Clear" }));
		expect(await screen.findByText("No files inspected yet.")).toBeTruthy();
		expect(platform.dialogs[0]?.tone).toBe("danger");
	});
});

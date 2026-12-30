import { createFakePlatform, fakeFile } from "@openware/tool-sdk/testing";
import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { describe, expect, it } from "vitest";
import { InspectPanel } from "./inspect-panel.tsx";

describe("InspectPanel", () => {
	it("inspects opened files and keeps the history in scratch storage", async () => {
		const platform = createFakePlatform({ telemetryEvents: ["file_inspected", "report_saved"] });
		platform.queueFiles(fakeFile("wiki.txt", "Wikipedia", "text/plain"));
		render(() => <InspectPanel openware={platform.openware} />);

		fireEvent.click(screen.getByRole("button", { name: "Open files" }));
		expect(await screen.findByText("11e60398")).toBeTruthy();
		// The toast is the action's last step, so the rest has happened once it is there.
		await waitFor(() =>
			expect(platform.toasts).toEqual([{ message: "Inspected 1 file", kind: "success" }]),
		);
		expect(platform.events).toEqual([{ name: "file_inspected", props: { count: 1 } }]);
		expect(platform.scratch.has("inspect/history.json")).toBe(true);

		fireEvent.click(screen.getByRole("button", { name: "Save report" }));
		await waitFor(() => expect(platform.saved).toHaveLength(1));
		expect(new TextDecoder().decode(platform.saved[0]?.data)).toContain("11e60398  9  wiki.txt");

		fireEvent.click(screen.getByRole("button", { name: "Print report" }));
		await waitFor(() => expect(platform.printed).toHaveLength(1));
		expect(platform.printed[0]?.name).toBe("checksums.pdf");
		expect(new TextDecoder().decode(platform.printed[0]?.data)).toContain("wiki.txt");

		fireEvent.click(screen.getByRole("button", { name: "Send report" }));
		await waitFor(() => expect(platform.sent).toHaveLength(1));
		expect(platform.sent[0]?.files.map((file) => [file.name, file.type])).toEqual([
			["checksums.txt", "text/plain"],
		]);
		expect(new TextDecoder().decode(platform.sent[0]?.files[0]?.data)).toContain("wiki.txt");
		expect(platform.saved).toHaveLength(1);
	});

	it("saves each change to the session, titled after the newest file", async () => {
		const platform = createFakePlatform();
		platform.queueFiles(fakeFile("wiki.txt", "Wikipedia", "text/plain"));
		render(() => <InspectPanel openware={platform.openware} />);

		fireEvent.click(screen.getByRole("button", { name: "Open files" }));
		// The list shows a row only once the session holds it.
		expect(await screen.findByText("wiki.txt")).toBeTruthy();
		expect(platform.sessionSaves).toEqual([
			{
				state: { inspected: [{ name: "wiki.txt", size: 9, checksum: "11e60398" }] },
				title: "wiki.txt",
			},
		]);

		fireEvent.click(screen.getByRole("button", { name: "Clear" }));
		await waitFor(() => expect(platform.sessionSaves).toHaveLength(2));
		expect(platform.sessionSaves[1]).toEqual({ state: { inspected: [] } });
	});

	it("starts a reopened session from its own state, not from the device's history", async () => {
		const kept = { name: "kept.bin", size: 4, checksum: "00000004" };
		const platform = createFakePlatform({ sessionState: { inspected: [kept] } });
		const history = JSON.stringify([{ name: "old.bin", size: 2048, checksum: "abcdef01" }]);
		platform.scratch.set("inspect/history.json", new TextEncoder().encode(history).buffer);
		render(() => <InspectPanel openware={platform.openware} />);

		expect(await screen.findByText("kept.bin")).toBeTruthy();
		expect(screen.queryByText("old.bin")).toBeNull();
		expect(platform.sessionSaves).toEqual([]);
	});

	it("restores history and clears it after confirmation", async () => {
		const platform = createFakePlatform();
		const history = JSON.stringify([{ name: "old.bin", size: 2048, checksum: "abcdef01" }]);
		platform.scratch.set("inspect/history.json", new TextEncoder().encode(history).buffer);
		render(() => <InspectPanel openware={platform.openware} />);

		expect(await screen.findByText("old.bin")).toBeTruthy();
		expect(screen.getByText("2.0 KB")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Clear" }));
		expect(await screen.findByText("No files inspected yet.")).toBeTruthy();
		expect(platform.dialogs[0]?.tone).toBe("danger");
	});

	it("shows a failed save in an alert and lists only what scratch storage holds", async () => {
		const platform = createFakePlatform({ scratchQuota: 0 });
		platform.queueFiles(fakeFile("wiki.txt", "Wikipedia", "text/plain"));
		render(() => <InspectPanel openware={platform.openware} />);

		fireEvent.click(screen.getByRole("button", { name: "Open files" }));
		expect((await screen.findByRole("alert")).textContent).toBe("Scratch storage quota exceeded");
		expect(screen.getByText("No files inspected yet.")).toBeTruthy();
		expect(screen.queryByText("wiki.txt")).toBeNull();
		expect(platform.toasts).toEqual([]);
		await waitFor(() =>
			expect(
				(screen.getByRole("button", { name: "Open files" }) as HTMLButtonElement).disabled,
			).toBe(false),
		);
	});

	it("keeps the saved history when a later save fails, and clears the alert on the next success", async () => {
		// Room for one inspected file, not for two.
		const platform = createFakePlatform({ scratchQuota: 80 });
		platform.queueFiles(fakeFile("wiki.txt", "Wikipedia", "text/plain"));
		platform.queueFiles(fakeFile("more.txt", "Wikipedia", "text/plain"));
		render(() => <InspectPanel openware={platform.openware} />);

		fireEvent.click(screen.getByRole("button", { name: "Open files" }));
		expect(await screen.findByText("wiki.txt")).toBeTruthy();
		await waitFor(() => expect(platform.toasts).toHaveLength(1));
		fireEvent.click(screen.getByRole("button", { name: "Open files" }));
		expect((await screen.findByRole("alert")).textContent).toBe("Scratch storage quota exceeded");
		expect(screen.queryByText("more.txt")).toBeNull();
		expect(screen.getByText("wiki.txt")).toBeTruthy();

		fireEvent.click(screen.getByRole("button", { name: "Clear" }));
		expect(await screen.findByText("No files inspected yet.")).toBeTruthy();
		expect(screen.queryByRole("alert")).toBeNull();
	});
});

import { render } from "solid-js/web";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { modalState } from "../../services/modal.ts";
import type { StoredFile } from "../../services/scratch.ts";
import { toastState } from "../../services/toasts.ts";
import { DeviceFiles } from "./device-files.tsx";

const storage = vi.hoisted(() => ({
	remove: vi.fn<(path: string) => Promise<void>>(),
}));
vi.mock("../../services/scratch.ts", () => ({
	createScratch: () => ({ delete: storage.remove }),
}));
vi.mock("../../releases.ts", () => ({
	releases: { find: () => undefined, tools: () => [] },
}));

const NOTES: StoredFile = { tool: "viewer", path: "notes.txt", size: 3 };
const GROUP = { tool: "viewer", name: "Viewer", project: "viewer", files: [NOTES], used: 3 };

describe("device files", () => {
	let dispose = () => {};
	let root: HTMLElement;

	beforeEach(() => {
		storage.remove.mockReset();
		root = document.createElement("div");
		document.body.append(root);
	});
	afterEach(async () => {
		while (modalState.current() !== undefined) modalState.cancel();
		for (const toast of toastState.toasts()) toastState.dismiss(toast.id);
		await vi.waitFor(() => expect(toastState.toasts()).toEqual([]));
		dispose();
		document.body.replaceChildren();
	});

	const mount = () => {
		dispose = render(() => <DeviceFiles groups={[GROUP]} onChange={async () => {}} />, root);
	};
	const button = (label: string) =>
		[...root.querySelectorAll("button")].find((candidate) =>
			candidate.textContent?.startsWith(label),
		);

	it("name Download and Delete in a tooltip, since narrow screens show only their icons", () => {
		mount();
		expect(button("Download")?.title).toBe("Download");
		expect(button("Delete")?.title).toBe("Delete");
		expect(button("Open with")?.title).toBe("");
	});

	it("report a delete that failed, and keep the file listed", async () => {
		storage.remove.mockRejectedValue(new Error("The database connection is closing."));
		mount();
		button("Delete")?.click();
		expect(modalState.current()).toMatchObject({ kind: "confirm", source: { from: "shell" } });
		modalState.close(true);

		await vi.waitFor(() => expect(toastState.toasts()).toHaveLength(1));
		expect(toastState.toasts()[0]).toMatchObject({
			source: { from: "shell" },
			kind: "error",
			message: "Could not delete notes.txt. The database connection is closing.",
		});
		expect(root.querySelector(".file-name__label")?.textContent).toBe("notes.txt");
	});
});

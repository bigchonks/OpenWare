import { render } from "solid-js/web";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { modalState } from "../../services/modal.ts";
import type { StoredFile } from "../../services/scratch.ts";
import { toastState } from "../../services/toasts.ts";
import { DeviceFiles } from "./device-files.tsx";

const storage = vi.hoisted(() => ({
	list: vi.fn<() => Promise<StoredFile[]>>(),
	remove: vi.fn<(path: string) => Promise<void>>(),
}));
vi.mock("../../services/scratch.ts", () => ({
	listAllScratch: storage.list,
	createScratch: () => ({ delete: storage.remove }),
}));
vi.mock("../../releases.ts", () => ({
	releases: { find: () => undefined, tools: () => [] },
}));

const NOTES: StoredFile = { tool: "viewer", path: "notes.txt", size: 3 };

describe("device files", () => {
	let dispose = () => {};
	let root: HTMLElement;

	beforeEach(() => {
		storage.list.mockReset();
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
		dispose = render(() => <DeviceFiles />, root);
	};
	const button = (label: string) =>
		[...root.querySelectorAll("button")].find((candidate) =>
			candidate.textContent?.startsWith(label),
		);

	it("say that storage could not be read, and load it when asked to try again", async () => {
		storage.list.mockRejectedValueOnce(new Error("The operation is insecure."));
		storage.list.mockResolvedValue([NOTES]);
		mount();
		expect(root.textContent).toContain("Loading files...");
		await vi.waitFor(() =>
			expect(root.querySelector('[role="alert"]')?.textContent).toBe(
				"The files in this browser could not be read.",
			),
		);
		expect(root.textContent).not.toContain("Loading files...");

		button("Try again")?.click();
		await vi.waitFor(() =>
			expect(root.querySelector(".file-name__label")?.textContent).toBe("notes.txt"),
		);
		expect(root.querySelector('[role="alert"]')).toBeNull();
	});

	it("name Download and Delete in a tooltip, since narrow screens show only their icons", async () => {
		storage.list.mockResolvedValue([NOTES]);
		mount();
		await vi.waitFor(() => expect(button("Delete")).toBeDefined());
		expect(button("Download")?.title).toBe("Download");
		expect(button("Delete")?.title).toBe("Delete");
		expect(button("Open with")?.title).toBe("");
	});

	it("report a delete that failed, and keep the file listed", async () => {
		storage.list.mockResolvedValue([NOTES]);
		storage.remove.mockRejectedValue(new Error("The database connection is closing."));
		mount();
		await vi.waitFor(() => expect(button("Delete")).toBeDefined());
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

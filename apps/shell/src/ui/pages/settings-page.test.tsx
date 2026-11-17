import { render } from "solid-js/web";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { modalState } from "../../services/modal.ts";
import type { StoredFile } from "../../services/scratch.ts";
import { toastState } from "../../services/toasts.ts";
import { SettingsPage } from "./settings-page.tsx";

const storage = vi.hoisted(() => ({
	list: vi.fn<() => Promise<StoredFile[]>>(),
	clear: vi.fn<(tool: string) => Promise<void>>(),
}));
vi.mock("../../services/scratch.ts", () => ({
	SCRATCH_QUOTA_BYTES: 50 * 1024 * 1024,
	listAllScratch: storage.list,
	clearScratch: storage.clear,
}));
vi.mock("../../releases.ts", () => ({
	releases: {
		find: (id: string) => (id === "viewer" ? { name: "Viewer", project: "viewer" } : undefined),
		tools: () => [],
		release: () => undefined,
		environment: () => undefined,
	},
}));
// The theme service asks the browser for its colour scheme on import, which jsdom cannot answer.
vi.mock("../settings/theme-options.tsx", () => ({ ThemeOptions: () => null }));

const NOTES: StoredFile = { tool: "viewer", path: "notes.txt", size: 3 };
const UNREADABLE = "The storage of this browser could not be read.";

describe("storage settings", () => {
	let dispose = () => {};
	let root: HTMLElement;

	beforeEach(() => {
		storage.list.mockReset();
		storage.clear.mockReset();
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
		dispose = render(() => <SettingsPage />, root);
	};
	const button = (label: string) =>
		[...root.querySelectorAll("button")].find((candidate) =>
			candidate.textContent?.startsWith(label),
		);
	const usageNames = () =>
		[...root.querySelectorAll(".usage-row__name")].map((name) => name.textContent);

	it("say that storage could not be read, and load it when asked to try again", async () => {
		storage.list.mockRejectedValueOnce(new Error("The operation is insecure."));
		storage.list.mockResolvedValue([NOTES]);
		mount();
		expect(root.textContent).toContain("Loading storage...");
		await vi.waitFor(() =>
			expect(root.querySelector('[role="alert"]')?.textContent).toBe(UNREADABLE),
		);
		expect(root.textContent).not.toContain("Loading storage...");

		const retry = button("Try again");
		retry?.focus();
		retry?.click();
		await vi.waitFor(() => expect(usageNames()).toEqual(["Viewer"]));
		expect(root.querySelector('[role="alert"]')).toBeNull();
		// The button went with the message, so the card's heading takes its focus.
		await vi.waitFor(() => expect(document.activeElement?.id).toBe("storage-heading"));
	});

	it("report a clear that failed, and keep the app listed", async () => {
		storage.list.mockResolvedValue([NOTES]);
		storage.clear.mockRejectedValue(new Error("The database connection is closing."));
		mount();
		await vi.waitFor(() => expect(button("Clear")).toBeDefined());
		button("Clear")?.click();
		expect(modalState.current()).toMatchObject({ kind: "confirm", source: { from: "shell" } });
		modalState.close(true);

		await vi.waitFor(() => expect(toastState.toasts()).toHaveLength(1));
		expect(storage.clear).toHaveBeenCalledWith("viewer");
		expect(toastState.toasts()[0]).toMatchObject({
			source: { from: "shell" },
			kind: "error",
			message: "Could not clear Viewer storage. The database connection is closing.",
		});
		expect(usageNames()).toEqual(["Viewer"]);
	});

	it("move focus to the next app's Clear button, then to the Storage heading", async () => {
		const stored = [NOTES, { tool: "editor", path: "draft.txt", size: 5 }];
		storage.list.mockImplementation(async () => [...stored]);
		storage.clear.mockImplementation(async (tool) => {
			stored.splice(
				stored.findIndex((file) => file.tool === tool),
				1,
			);
		});
		mount();
		await vi.waitFor(() => expect(usageNames()).toEqual(["editor", "Viewer"]));

		for (const [left, focused] of [
			[["Viewer"], "Clear Viewer storage"],
			[[], "Storage"],
		] as const) {
			const clear = button("Clear");
			clear?.focus();
			clear?.click();
			modalState.close(true);
			await vi.waitFor(() => expect(usageNames()).toEqual(left));
			await vi.waitFor(() => expect(document.activeElement?.textContent).toBe(focused));
		}
		expect(document.activeElement?.id).toBe("storage-heading");
	});
});

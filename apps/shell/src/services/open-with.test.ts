import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ShellTool } from "../releases.ts";
import { handoffState } from "./handoff.ts";
import { modalState } from "./modal.ts";
import { openWith } from "./open-with.ts";
import { TOAST_EXIT_MS, toastState } from "./toasts.ts";

const navigate = vi.hoisted(() => vi.fn());
vi.mock("../router.ts", () => ({ router: { navigate } }));
vi.mock("../releases.ts", () => ({
	releases: {
		tools: () => [{ id: "viewer", name: "Viewer", capabilities: ["files.open"] } as ShellTool],
	},
}));

const FILE = { name: "notes.txt", type: "text/plain", data: new ArrayBuffer(4), lastModified: 0 };
const messages = () => toastState.toasts().map((toast) => toast.message);

describe("open with", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => {
		for (const toast of toastState.toasts()) toastState.dismiss(toast.id);
		vi.advanceTimersByTime(TOAST_EXIT_MS);
		handoffState.discard();
		navigate.mockReset();
		vi.useRealTimers();
	});

	it("shows a notice while a slow file loads, then opens the chosen app", async () => {
		const { promise, resolve } = Promise.withResolvers<typeof FILE>();
		const opening = openWith({ name: FILE.name }, () => promise);
		modalState.close("viewer");
		await vi.advanceTimersByTimeAsync(299);
		expect(messages()).toEqual([]);
		await vi.advanceTimersByTimeAsync(1);
		expect(messages()).toEqual(["Getting notes.txt..."]);
		resolve(FILE);
		await opening;
		expect(toastState.isLeaving(toastState.toasts()[0]?.id ?? 0)).toBe(true);
		expect(handoffState.waitingFor("viewer")?.name).toBe("notes.txt");
		expect(navigate).toHaveBeenCalledWith("/t/viewer");
	});

	it("says the file could not be opened and stays on the page when loading fails", async () => {
		const opening = openWith({ name: FILE.name }, async () => {
			throw new Error("The file is gone.");
		});
		modalState.close("viewer");
		await opening;
		expect(messages()).toEqual(["Could not open notes.txt. The file is gone."]);
		expect(toastState.toasts()[0]?.kind).toBe("error");
		expect(handoffState.waitingFor("viewer")).toBeNull();
		expect(navigate).not.toHaveBeenCalled();
	});
});

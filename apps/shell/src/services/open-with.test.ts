import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ShellTool } from "../releases.ts";
import { handoffState } from "./handoff.ts";
import { modalState } from "./modal.ts";
import { openWith } from "./open-with.ts";
import { TOAST_DURATION_MS, TOAST_EXIT_MS, toastState } from "./toasts.ts";

const page = vi.hoisted(() => ({ path: "/files", navigate: vi.fn() }));
vi.mock("../router.ts", () => ({
	router: { path: () => page.path, navigate: page.navigate },
}));
const navigate = page.navigate;
vi.mock("../releases.ts", () => ({
	releases: {
		tools: () => [
			{
				id: "viewer",
				name: "Viewer",
				capabilities: ["files.open"],
				opens: [],
			} as unknown as ShellTool,
		],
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
		page.path = "/files";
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
		expect(handoffState.waitingFor("viewer")?.files[0]?.name).toBe("notes.txt");
		expect(navigate).toHaveBeenCalledWith("/t/viewer");
	});

	it("keeps the notice for as long as the file loads", async () => {
		const { promise, resolve } = Promise.withResolvers<typeof FILE>();
		const opening = openWith({ name: FILE.name }, () => promise);
		modalState.close("viewer");
		await vi.advanceTimersByTimeAsync(300 + TOAST_DURATION_MS * 12);
		expect(messages()).toEqual(["Getting notes.txt..."]);
		expect(toastState.isLeaving(toastState.toasts()[0]?.id ?? 0)).toBe(false);
		resolve(FILE);
		await opening;
		await vi.advanceTimersByTimeAsync(TOAST_EXIT_MS);
		expect(messages()).toEqual([]);
	});

	it("offers the app instead of opening it when the user moved to another page meanwhile", async () => {
		const { promise, resolve } = Promise.withResolvers<typeof FILE>();
		const opening = openWith({ name: FILE.name }, () => promise);
		modalState.close("viewer");
		await vi.advanceTimersByTimeAsync(0);
		page.path = "/settings";
		resolve(FILE);
		await opening;
		expect(navigate).not.toHaveBeenCalled();
		expect(handoffState.waitingFor("viewer")?.files[0]?.name).toBe("notes.txt");
		const offer = toastState.toasts().at(-1);
		expect(offer).toMatchObject({
			source: { from: "shell" },
			message: "notes.txt is ready to open in Viewer.",
			sticky: true,
		});
		expect(offer?.action?.label).toBe("Open Viewer");
		offer?.action?.run();
		expect(navigate).toHaveBeenCalledWith("/t/viewer");
	});

	describe("withdraws the offer", () => {
		const OFFER = "notes.txt is ready to open in Viewer.";

		async function offerFromAnotherPage(): Promise<void> {
			const { promise, resolve } = Promise.withResolvers<typeof FILE>();
			const opening = openWith({ name: FILE.name }, () => promise);
			modalState.close("viewer");
			await vi.advanceTimersByTimeAsync(0);
			page.path = "/settings";
			resolve(FILE);
			await opening;
			expect(messages()).toEqual([OFFER]);
		}

		async function expectWithdrawn(): Promise<void> {
			const offer = toastState.toasts().find((toast) => toast.message === OFFER);
			expect(toastState.isLeaving(offer?.id ?? 0)).toBe(true);
			await vi.advanceTimersByTimeAsync(TOAST_EXIT_MS);
			expect(messages()).not.toContain(OFFER);
		}

		it("keeps it while the file waits", async () => {
			await offerFromAnotherPage();
			await vi.advanceTimersByTimeAsync(TOAST_DURATION_MS * 12);
			expect(messages()).toEqual([OFFER]);
			expect(toastState.isLeaving(toastState.toasts()[0]?.id ?? 0)).toBe(false);
		});

		it("when the app takes the file", async () => {
			await offerFromAnotherPage();
			expect(handoffState.take("viewer")[0]?.name).toBe("notes.txt");
			await expectWithdrawn();
		});

		it("when the app does not open that type of file", async () => {
			await offerFromAnotherPage();
			expect(handoffState.take("viewer", ["application/pdf"])).toEqual([]);
			await expectWithdrawn();
		});

		it("when the file is discarded", async () => {
			await offerFromAnotherPage();
			handoffState.discard();
			await expectWithdrawn();
		});

		it("when another file takes its place", async () => {
			await offerFromAnotherPage();
			handoffState.offer("viewer", [{ ...FILE, name: "later.txt" }]);
			await expectWithdrawn();
			expect(handoffState.waitingFor("viewer")?.files[0]?.name).toBe("later.txt");
		});
	});

	it("adds nothing when the user is already in the chosen app", async () => {
		const { promise, resolve } = Promise.withResolvers<typeof FILE>();
		const opening = openWith({ name: FILE.name }, () => promise);
		modalState.close("viewer");
		await vi.advanceTimersByTimeAsync(0);
		page.path = "/t/viewer";
		resolve(FILE);
		await opening;
		expect(navigate).not.toHaveBeenCalled();
		expect(messages()).toEqual([]);
		expect(handoffState.waitingFor("viewer")?.files[0]?.name).toBe("notes.txt");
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

import { createRoot } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createToasts, TOAST_DURATION_MS, TOAST_EXIT_MS } from "./toasts.ts";

const messages = (toasts: ReturnType<typeof createToasts>) =>
	toasts.toasts().map((toast) => toast.message);

describe("toasts", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	const create = () => createRoot(() => createToasts());

	it("leave after five seconds with a short exit motion", () => {
		const toasts = create();
		const id = toasts.show("Example", "Saved");
		vi.advanceTimersByTime(TOAST_DURATION_MS - 1);
		expect(toasts.isLeaving(id)).toBe(false);
		vi.advanceTimersByTime(1);
		expect(toasts.isLeaving(id)).toBe(true);
		expect(messages(toasts)).toEqual(["Saved"]);
		vi.advanceTimersByTime(TOAST_EXIT_MS);
		expect(messages(toasts)).toEqual([]);
	});

	it("keep errors until they are dismissed", () => {
		const toasts = create();
		const id = toasts.show("Example", "Could not save", "error");
		vi.advanceTimersByTime(TOAST_DURATION_MS * 10);
		expect(messages(toasts)).toEqual(["Could not save"]);
		toasts.dismiss(id);
		vi.advanceTimersByTime(TOAST_EXIT_MS);
		expect(messages(toasts)).toEqual([]);
	});

	it("pause the countdown and resume with the time that was left", () => {
		const toasts = create();
		toasts.show("Example", "Saved");
		vi.advanceTimersByTime(3000);
		toasts.pause();
		vi.advanceTimersByTime(TOAST_DURATION_MS * 4);
		expect(messages(toasts)).toEqual(["Saved"]);
		toasts.resume();
		vi.advanceTimersByTime(1999);
		expect(toasts.isLeaving(1)).toBe(false);
		vi.advanceTimersByTime(1 + TOAST_EXIT_MS);
		expect(messages(toasts)).toEqual([]);
	});

	it("give a toast shown while paused its full time once resumed", () => {
		const toasts = create();
		toasts.pause();
		toasts.show("Example", "Saved");
		vi.advanceTimersByTime(TOAST_DURATION_MS * 2);
		toasts.resume();
		vi.advanceTimersByTime(TOAST_DURATION_MS - 1);
		expect(messages(toasts)).toEqual(["Saved"]);
	});

	it("show at most four, dropping the oldest", () => {
		const toasts = create();
		for (const message of ["one", "two", "three", "four", "five"]) toasts.show("Suite", message);
		expect(messages(toasts)).toEqual(["two", "three", "four", "five"]);
	});

	it("keep an error when newer toasts push older ones out", () => {
		const toasts = create();
		toasts.show("Example", "Could not save", "error");
		for (const message of ["one", "two", "three", "four"]) toasts.show("Suite", message, "success");
		expect(messages(toasts)).toEqual(["Could not save", "two", "three", "four"]);
	});

	it("make room among errors only when every toast is an error", () => {
		const toasts = create();
		for (const message of ["one", "two", "three", "four"]) toasts.show("Suite", message, "error");
		toasts.show("Suite", "five", "error");
		expect(messages(toasts)).toEqual(["two", "three", "four", "five"]);
		toasts.show("Suite", "Saved", "success");
		expect(messages(toasts)).toEqual(["two", "three", "four", "five"]);
		vi.advanceTimersByTime(TOAST_DURATION_MS * 2);
		expect(messages(toasts)).toEqual(["two", "three", "four", "five"]);
	});

	it("carry an optional action", () => {
		const toasts = create();
		const run = vi.fn();
		toasts.show("Example", "Saved notes.txt", "success", { label: "Open in another app", run });
		const [toast] = toasts.toasts();
		expect(toast?.action?.label).toBe("Open in another app");
		toast?.action?.run();
		expect(run).toHaveBeenCalledOnce();
	});

	it("time out a toast with an action like any other, so no status stays behind", () => {
		const toasts = create();
		toasts.show("Example", "Saved notes.txt", "success", {
			label: "Open in another app",
			run: vi.fn(),
		});
		vi.advanceTimersByTime(TOAST_DURATION_MS - 1);
		expect(messages(toasts)).toEqual(["Saved notes.txt"]);
		vi.advanceTimersByTime(1 + TOAST_EXIT_MS);
		expect(messages(toasts)).toEqual([]);
	});
});

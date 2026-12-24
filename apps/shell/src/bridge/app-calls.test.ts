import type { CallMessage } from "@openware/tool-sdk/protocol";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CALL_TIMEOUT_MS, createAppCalls } from "./app-calls.ts";

const posted: CallMessage[] = [];
const post = (message: CallMessage) => void posted.push(message);
beforeEach(() => {
	posted.length = 0;
	vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

it("gives each call its own answer, whatever order they come in", async () => {
	const calls = createAppCalls(post);
	const [first, second] = [calls.ask({ op: "about" }), calls.ask({ op: "state" })];
	const [a, b] = posted.map((message) => message.id);
	expect(calls.settle({ type: "answer", id: b, ok: true, result: "two" })).toBe(true);
	expect(calls.settle({ type: "answer", id: a, ok: false, error: "Not now" })).toBe(true);
	expect(await second).toBe("two");
	await expect(first).rejects.toThrow("Not now");
});

it("leaves other messages alone, and ignores an answer nobody waits for", () => {
	const calls = createAppCalls(post);
	expect(calls.settle({ type: "request", id: 1, method: "ui.toast" })).toBe(false);
	expect(calls.settle({ type: "answer", id: 1, ok: true, result: { name: 5 } })).toBe(false);
	expect(calls.settle({ type: "answer", id: 9, ok: true, result: "late" })).toBe(true);
});

it("ends a call when the app goes or does not answer", async () => {
	const calls = createAppCalls(post);
	const gone = calls.ask({ op: "about" });
	calls.end();
	await expect(gone).rejects.toThrow("The app was closed");
	const silent = calls.ask({ op: "about" });
	vi.advanceTimersByTime(CALL_TIMEOUT_MS);
	await expect(silent).rejects.toThrow("did not answer");
});

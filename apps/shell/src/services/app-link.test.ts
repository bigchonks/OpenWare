import { afterEach, describe, expect, it, vi } from "vitest";
import { readAnswer, readCall, writeAnswer, writeCall } from "./app-link.ts";

const bytes = (...values: number[]) => new Uint8Array(values);

afterEach(() => {
	vi.unstubAllGlobals();
	vi.resetModules();
});

describe("a message between two windows", () => {
	it("carries a call and its files, whose bytes may be anything", () => {
		const files = [
			{ name: "a.txt", bytes: bytes(10, 13, 0, 255) },
			{ name: "empty.txt", bytes: bytes() },
			{ name: "b.txt", bytes: bytes(1) },
		];
		const call = { op: "run", command: "file.import", args: { at: 1 }, files } as const;
		expect(readCall(writeCall({ ...call, files: [...files] }))).toEqual({ ...call, files });
		expect(readCall(writeCall({ op: "about" }))).toEqual({ op: "about" });
	});

	it("carries an answer as text or as a file, and a problem as an error", () => {
		expect(readAnswer(writeAnswer({ ok: true, result: "Zeile\nzwei ü" }))).toBe("Zeile\nzwei ü");
		const file = { name: "ü.docx", bytes: bytes(80, 75, 10) };
		expect(readAnswer(writeAnswer({ ok: true, file }))).toEqual(file);
		expect(() => readAnswer(writeAnswer({ ok: false, error: "Select some text first" }))).toThrow(
			"Select some text first",
		);
		expect(() => readAnswer(bytes())).toThrow("The app did not answer");
	});
});

describe("an app's window", () => {
	it("answers the calls that wait, one after the other, once its app has started", async () => {
		vi.stubGlobal("openwareWindow", { app: "press", version: "0.1.0", token: "t0" });
		const waiting = [writeCall({ op: "about" }), writeCall({ op: "run", command: "bad" })];
		const answers: [string, string][] = [];
		let next = 0;
		vi.stubGlobal(
			"fetch",
			vi.fn(async (path: string, init: RequestInit) => {
				expect(new Headers(init.headers).get("X-Openware-Window")).toBe("t0");
				if (path !== "/window/calls") {
					const body = new TextDecoder().decode(init.body as Uint8Array);
					answers.push([path, body]);
					return new Response(null, { status: 204 });
				}
				const call = waiting.shift();
				if (call === undefined) return new Response(null, { status: 204 });
				next += 1;
				return new Response(call, { headers: { "X-Call": String(next) } });
			}),
		);
		vi.resetModules();
		const { watchCalls } = await import("./app-link.ts");
		const { setWindowAsk } = await import("./window-session.ts");
		const stop = watchCalls();
		setWindowAsk(() => async (call) => {
			if (call.op === "run") throw new Error("There is no command bad");
			return "A word processor";
		});
		await vi.waitFor(() => expect(answers).toHaveLength(2));
		expect(answers).toEqual([
			["/window/calls/1", '{"ok":true,"result":"A word processor"}\n'],
			["/window/calls/2", '{"ok":false,"error":"There is no command bad"}\n'],
		]);
		stop();
	});
});

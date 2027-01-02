import type { ToolCall } from "@openware/platform/assistant";
import type { AppCall } from "@openware/tool-sdk";
import { beforeEach, expect, it, vi } from "vitest";
import type { OpenDocument } from "./documents.ts";
import { carryOut, doing, lookedAt, type Work } from "./tools.ts";

const services = vi.hoisted(() => ({
	open: new Map<string, unknown>(),
	downloaded: vi.fn(),
	uploaded: vi.fn(async () => ({ id: "f" })),
	status: "signed-in",
}));
vi.mock("./documents.ts", () => ({
	openDocument: (id: string) => services.open.get(id),
	newDocument: async () => services.open.get("new"),
	reopenDocument: async (id: string) => services.open.get(id),
	listDocuments: async (search: string) => `listed ${search}`,
}));
vi.mock("../files.ts", () => ({ downloadFile: services.downloaded }));
vi.mock("../cloud.ts", () => ({ saveCloudFile: services.uploaded }));
vi.mock("../account.ts", () => ({ account: { state: () => ({ status: services.status }) } }));

const calls: AppCall[] = [];
const app = async (call: AppCall) => {
	calls.push(call);
	if (call.op === "run" && call.command === "bad") throw new Error("Select some text first");
	if (call.op === "read") return call.changed ? "one line changed" : "one line";
	if (call.op === "save") return { name: "a.docx", bytes: new Uint8Array([1]) };
	return `did ${call.op}`;
};
const document = (id: string): OpenDocument => ({
	id,
	app: { id: "press", name: "Press" },
	title: "Letter",
	ask: async () => app,
});

let work: Work;
let allowed: boolean;
const asked = vi.fn();
beforeEach(() => {
	calls.length = 0;
	asked.mockClear();
	services.downloaded.mockClear();
	services.status = "signed-in";
	services.open = new Map([
		["new", document("new")],
		["mine", document("mine")],
	]);
	allowed = true;
	work = {
		signal: new AbortController().signal,
		document: undefined,
		agreed: async () => true,
		made: new Set(),
		told: new Set(),
		files: new Map([["a.txt", { name: "a.txt", bytes: new Uint8Array([7]) }]]),
		allowed: async (consent, held) => {
			asked(consent.kind, held.id);
			return allowed;
		},
	};
});

const call = (name: string, args: Record<string, unknown> = {}): ToolCall => ({
	id: "c",
	name,
	args,
});
const run = (...commands: string[]) =>
	call("run", { steps: commands.map((command) => ({ command })) });

it("goes on in the document it opened, which is its own", async () => {
	await expect(carryOut(call("state"), work)).rejects.toThrow("No document is open");
	expect(await carryOut(call("open_app", { app: "press" }), work)).toBe(
		"Document new is open in Press and on screen.\nWhat Press can do:\ndid about\n\nThe document now:\none line",
	);
	expect(work.document?.id).toBe("new");
	expect(await carryOut(run("text.type", "text.delete"), work)).toBe(
		"text.type: did run\ntext.delete: did run\n\nThe document now:\none line changed",
	);
	expect(asked).not.toHaveBeenCalled();
	expect(doing(run("text.type"), work, () => "Press")).toBe("Working in Press");
});

it("says every step of work in an app the same way", () => {
	const held = { document: document("mine") };
	for (const name of ["commands", "describe", "read", "state", "run"])
		expect(doing(call(name), held, () => "Press")).toBe("Working in Press");
	expect(doing(call("open_app", { app: "press" }), held, () => "Press")).toBe("Opening Press");
});

it("answers many steps without a result in one line", async () => {
	services.open.set("mine", {
		...document("mine"),
		ask: async () => async (asked: AppCall) => (asked.op === "read" ? "" : "Done."),
	});
	work.document = document("mine");
	expect(await carryOut(run("text.type", "text.bold"), work)).toBe("All 2 steps are done.");
	expect(await carryOut(run("text.type"), work)).toBe("text.type: Done.");
});

it("stops at the first problem and says how far it came", async () => {
	work.document = document("mine");
	await expect(carryOut(run("text.type", "bad", "text.bold", "text.type"), work)).rejects.toThrow(
		"text.type: did run\nbad failed: Select some text first\nThe 2 after it did not run.\n\nThe document now:\none line changed",
	);
	expect(calls.filter(({ op }) => op === "run")).toHaveLength(2);
});

it("tells what an app can do once, and what the document holds each time", async () => {
	const first = await lookedAt(document("mine"), work);
	expect(first).toBe("What Press can do:\ndid about\n\nThe document now:\none line");
	expect(await lookedAt(document("mine"), work)).toBe("The document now:\none line");
	const silent = { ...document("mine"), ask: async () => Promise.reject(new Error("closed")) };
	expect(await lookedAt(silent, work)).toBe("");
});

it("works with an app that has no words for its document, and waits for them once", async () => {
	vi.useFakeTimers();
	const old = {
		...document("old"),
		ask: async () => (asked: AppCall) =>
			asked.op === "read" ? new Promise<string>(() => {}) : app(asked),
	};
	services.open.set("old", old);
	work.document = old;
	const seen = lookedAt(old, work);
	await vi.advanceTimersByTimeAsync(3_000);
	expect(await seen).toBe("What Press can do:\ndid about");
	vi.useRealTimers();
	expect(await carryOut(run("text.type"), work)).toBe("text.type: did run");
	await expect(carryOut(call("read"), work)).rejects.toThrow("Look at its state");
});

it("asks before it removes from the person's document, and does not when declined", async () => {
	work.document = document("mine");
	allowed = false;
	await expect(carryOut(run("text.delete"), work)).rejects.toThrow("declined");
	expect(asked).toHaveBeenCalledWith("remove", "mine");
	expect(calls).toEqual([]);
	await expect(carryOut(call("open_files", { files: ["a.txt"] }), work)).rejects.toThrow(
		"declined",
	);
});

it("gives attached files to commands, by name", async () => {
	work.document = document("mine");
	const steps = [{ command: "file.add", args: { at: 1 }, files: ["a.txt"] }];
	await carryOut(call("run", { steps }), work);
	expect(calls[0]).toMatchObject({ args: { at: 1 }, files: [{ name: "a.txt" }] });
	const none = [{ command: "file.add", files: ["b.txt"] }];
	await expect(carryOut(call("run", { steps: none }), work)).rejects.toThrow("no attached file");
});

it("saves to the computer or to the cloud", async () => {
	work.document = document("mine");
	expect(await carryOut(call("save", { to: "computer" }), work)).toContain("computer");
	expect(services.downloaded).toHaveBeenCalledWith("a.docx", expect.anything(), expect.any(String));
	expect(await carryOut(call("save", { to: "cloud" }), work)).toContain("cloud files");
	services.status = "signed-out";
	await expect(carryOut(call("save", { to: "cloud" }), work)).rejects.toThrow("sign in");
	await expect(carryOut(call("save", { to: "moon" }), work)).rejects.toThrow("computer or cloud");
});

it("refuses calls it does not know or cannot read", async () => {
	await expect(carryOut(call("toString"), work)).rejects.toThrow("no tool toString");
	await expect(carryOut({ ...call("run"), problem: "Not JSON" }, work)).rejects.toThrow("Not JSON");
	work.document = document("mine");
	await expect(carryOut(call("run", { steps: "text.type" }), work)).rejects.toThrow(
		"steps has to be",
	);
});

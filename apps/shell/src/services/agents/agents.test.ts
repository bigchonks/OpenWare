import type { FromHub, ToHub } from "@openware/platform/agent-messages";
import type { AppCall } from "@openware/tool-sdk";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { modalState } from "../modal.ts";
import { agents } from "./agents.ts";

const services = vi.hoisted(() => ({
	documents: new Map<string, unknown>(),
	shown: undefined as unknown,
	sent: new Map<string, Uint8Array>(),
	pause: vi.fn(async () => null),
	keep: vi.fn(async () => "https://openware.app/mcp/files/x"),
}));
vi.mock("../account.ts", () => ({
	account: {
		who: () => ({ status: "signed-in", id: "u" }),
		agentsOn: () => true,
		state: () => ({ status: "signed-in" }),
	},
}));
vi.mock("../sessions.ts", () => ({
	sessions: { open: () => [{ id: "mine", title: () => "Letter", tool: { name: "Press" } }] },
}));
vi.mock("../assistant/documents.ts", () => ({
	openDocument: (id: string) => services.documents.get(id),
	shownDocument: () => services.shown,
	newDocument: async () => services.documents.get("new"),
	reopenDocument: async (id: string) => services.documents.get(id),
	listDocuments: async () => "listed",
}));
vi.mock("./agent-api.ts", () => ({
	agentApi: {
		pause: services.pause,
		keep: services.keep,
		sent: async (name: string) => {
			const bytes = services.sent.get(name);
			return bytes === undefined ? undefined : { name, bytes };
		},
	},
}));

class Socket {
	static made: Socket[] = [];
	readonly said: ToHub[] = [];
	onmessage: ((event: { data: string }) => void) | null = null;
	close = vi.fn();
	constructor() {
		Socket.made.push(this);
	}
	send(text: string) {
		this.said.push(JSON.parse(text) as ToHub);
	}
}

const calls: AppCall[] = [];
let working: Promise<string>;
const app = async (call: AppCall) => {
	calls.push(call);
	if (call.op === "save") return { name: "a.docx", bytes: new Uint8Array([1]) };
	if (call.op === "read") return "";
	return call.op === "state" ? working : "Done.";
};
const document = (id: string) => ({
	id,
	app: { id: "press", name: "Press" },
	title: "Letter",
	ask: async () => app,
});

const socket = () => Socket.made.at(-1) as Socket;
const hear = (message: FromHub) => socket().onmessage?.({ data: JSON.stringify(message) });
let last = 0;
/** What an AI app's call comes to. */
async function use(tool: string, args: Record<string, unknown> = {}) {
	last += 1;
	const id = `call ${last}`;
	hear({ type: "call", id, app: "Claude Code", connection: "c", tool, args });
	return vi.waitFor(() => {
		const answer = socket().said.find((said) => said.id === id);
		if (answer?.type !== "answer") throw new Error("No answer yet");
		return answer;
	});
}
const step = (command: string, more: object = {}) => ({ steps: [{ command, ...more }] });

let stop: () => void;
beforeEach(() => {
	vi.stubGlobal("WebSocket", Socket);
	calls.length = 0;
	working = Promise.resolve("{}");
	services.documents = new Map(["mine", "new"].map((id) => [id, document(id)]));
	services.shown = document("mine");
	services.sent.clear();
	stop = agents.watch();
});
afterEach(() => {
	stop();
	vi.unstubAllGlobals();
});

it("says what is open here, and works in the document on screen", async () => {
	hear({ type: "who", id: "w" });
	expect(socket().said[0]).toMatchObject({
		...{ type: "here", id: "w" },
		open: [{ id: "mine", title: "Letter", app: "Press" }],
	});
	expect(await use("run", step("text.bold", { args: { on: true } }))).toMatchObject({
		...{ ok: true, text: "text.bold: Done." },
	});
	expect(calls[0]).toMatchObject({ op: "run", command: "text.bold", args: { on: true } });
	expect(agents.working()).toBe("Claude Code");
});

it("leaves what Undo takes back to the app, and asks the person about the rest", async () => {
	expect(await use("run", step("text.delete"))).toMatchObject({ ok: true });
	const printing = use("run", step("file.print"));
	await vi.waitFor(() => expect(modalState.current()).toBeDefined());
	expect(modalState.current()).toMatchObject({ request: { title: "Claude Code asks" } });
	modalState.close(false);
	expect(await printing).toMatchObject({ ok: false, text: expect.stringContaining("declined") });
	expect(calls.flatMap((call) => ("command" in call ? [call.command] : []))).toEqual([
		"text.delete",
	]);
});

it("takes files the app sent, and keeps one for it", async () => {
	const insert = step("insert.pictures", { files: ["photo.png"] });
	expect(await use("run", insert)).toMatchObject({
		...{ ok: false, text: expect.stringContaining("send_file") },
	});
	services.sent.set("photo.png", new Uint8Array([9]));
	expect(await use("run", insert)).toMatchObject({ ok: true });
	expect(calls.find(({ op }) => op === "run")).toMatchObject({ files: [{ name: "photo.png" }] });
	expect((await use("save", { to: "link" })).text).toContain("https://openware.app/mcp/files/x");
});

it("ends its work when the person stops it", async () => {
	working = new Promise(() => {});
	hear({ type: "call", id: "long", app: "Claude Code", connection: "c", tool: "state", args: {} });
	await vi.waitFor(() => expect(calls).toHaveLength(1));
	await agents.stop();
	expect(agents.working()).toBeNull();
	expect(services.pause).toHaveBeenCalledWith(true);
	expect(socket().said.filter(({ id }) => id === "long")).toEqual([]);
	working = Promise.resolve("next");
	expect(await use("state")).toMatchObject({ ok: true, text: "next" });
});

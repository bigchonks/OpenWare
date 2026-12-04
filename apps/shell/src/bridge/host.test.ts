import { themeFor } from "@openware/tool-sdk";
import {
	type Handlers,
	PROTOCOL,
	PROTOCOL_VERSION,
	type ResponseMessage,
} from "@openware/tool-sdk/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ShellTool } from "../releases.ts";
import { handoffState } from "../services/handoff.ts";
import { type ModalOwner, modalState } from "../services/modal.ts";
import { SHELL } from "../services/source.ts";
import { hostTool, MAX_PENDING, type ToolHost, transferList } from "./host.ts";

const bridge = vi.hoisted(() => ({
	handlers: {} as Record<string, (params: never) => unknown>,
	session: undefined as object | undefined,
}));
vi.mock("./handlers.ts", () => ({
	createHandlers: (_tool: unknown, session: object) => {
		bridge.session = session;
		return bridge.handlers as unknown as Handlers;
	},
}));

const TOOL = {
	id: "example",
	name: "Example",
	project: "example",
	capabilities: ["ui.dialog", "storage.scratch", "cloud.open"],
	telemetryEvents: [],
} as unknown as ShellTool;

const DIALOG = { title: "Clear?", message: "Sure?" };
const pause = () => new Promise((resolve) => setTimeout(resolve, 20));

describe("bridge host", () => {
	let frame: HTMLIFrameElement;
	let host: ToolHost;
	const ports: MessagePort[] = [];
	const events = { connected: vi.fn(), navigated: vi.fn() };

	beforeEach(() => {
		bridge.handlers = {};
		frame = document.createElement("iframe");
		document.body.append(frame);
		host = hostTool(TOOL, frame, { theme: themeFor("dark"), language: () => "de" }, events);
	});
	afterEach(() => {
		host.dispose();
		for (const port of ports.splice(0)) port.close();
		document.body.replaceChildren();
		vi.clearAllMocks();
	});

	/** Offers the host a port as a page would, and collects what the host sends back on it. */
	function connect(source: unknown = frame.contentWindow) {
		const channel = new MessageChannel();
		ports.push(channel.port1, channel.port2);
		const received: unknown[] = [];
		channel.port1.onmessage = (event) => received.push(event.data);
		// jsdom's MessageEvent accepts neither a window of its own nor a real port.
		const event = new Event("message");
		Object.defineProperties(event, {
			data: { value: { protocol: PROTOCOL, version: PROTOCOL_VERSION, type: "connect" } },
			source: { value: source },
			ports: { value: [channel.port2] },
		});
		window.dispatchEvent(event);
		const responses = () =>
			received.filter((message): message is ResponseMessage => {
				return (message as { type?: string }).type === "response";
			});
		const request = (id: number, method: string, params: unknown = null) =>
			channel.port1.postMessage({ type: "request", id, method, params });
		const answerTo = async (id: number) => {
			await vi.waitFor(() => expect(responses().some((answer) => answer.id === id)).toBe(true));
			return responses().find((answer) => answer.id === id);
		};
		return { received, responses, request, answerTo };
	}

	it("ignores a connection that does not come from the app's frame", async () => {
		const stranger = connect(window);
		const nobody = connect(null);
		await pause();
		expect(stranger.received).toEqual([]);
		expect(nobody.received).toEqual([]);
		expect(events.connected).not.toHaveBeenCalled();
	});

	it("tells the app's page what it may do once it connects", async () => {
		const page = connect();
		await vi.waitFor(() => expect(page.received).toHaveLength(1));
		expect(page.received[0]).toEqual({
			type: "ready",
			version: PROTOCOL_VERSION,
			toolId: "example",
			capabilities: ["ui.dialog", "storage.scratch", "cloud.open"],
			theme: null,
			language: "de",
		});
		expect(events.connected).toHaveBeenCalledOnce();
	});

	it("serves only the first page: a second connection ends the session", async () => {
		bridge.handlers["storage.scratch.list"] = () => [];
		const first = connect();
		await vi.waitFor(() => expect(first.received).toHaveLength(1));
		const second = connect();
		expect(events.navigated).toHaveBeenCalledOnce();
		first.request(1, "storage.scratch.list");
		second.request(1, "storage.scratch.list");
		await pause();
		expect(first.responses()).toEqual([]);
		expect(second.received).toEqual([]);
	});

	it("refuses requests beyond the cap until one in flight is answered", async () => {
		const waiting: ((confirmed: boolean) => void)[] = [];
		bridge.handlers["ui.dialog"] = () =>
			new Promise<{ confirmed: boolean }>((resolve) => {
				waiting.push((confirmed) => resolve({ confirmed }));
			});
		const page = connect();
		for (let id = 1; id <= MAX_PENDING + 1; id += 1) page.request(id, "ui.dialog", DIALOG);

		expect(await page.answerTo(MAX_PENDING + 1)).toMatchObject({
			ok: false,
			error: { code: "UNAVAILABLE", message: "Too many requests in flight" },
		});
		expect(waiting).toHaveLength(MAX_PENDING);
		expect(page.responses()).toHaveLength(1);

		waiting[0]?.(true);
		expect(await page.answerTo(1)).toMatchObject({ ok: true, result: { confirmed: true } });
		page.request(100, "ui.dialog", DIALOG);
		await vi.waitFor(() => expect(waiting).toHaveLength(MAX_PENDING + 1));
		page.request(101, "ui.dialog", DIALOG);
		expect(await page.answerTo(101)).toMatchObject({ ok: false, error: { code: "UNAVAILABLE" } });
	});

	it("counts a refused or failed request as answered", async () => {
		bridge.handlers["storage.scratch.list"] = () => {
			throw new Error("broken");
		};
		const page = connect();
		for (let id = 1; id <= MAX_PENDING * 2; id += 1) {
			page.request(id, id % 2 === 0 ? "files.save" : "storage.scratch.list");
		}
		const last = await page.answerTo(MAX_PENDING * 2);
		expect(last).toMatchObject({ ok: false, error: { code: "CAPABILITY_DENIED" } });
		expect(page.responses().map((answer) => (answer.ok ? "ok" : answer.error.code))).toEqual(
			Array.from({ length: MAX_PENDING }, () => ["INTERNAL", "CAPABILITY_DENIED"]).flat(),
		);
	});

	it("settles the app's call when a result cannot be sent", async () => {
		bridge.handlers["storage.scratch.list"] = () => [{ path: "a", size: () => 1 }];
		const page = connect();
		page.request(7, "storage.scratch.list");
		expect(await page.answerTo(7)).toEqual({
			type: "response",
			id: 7,
			ok: false,
			error: { code: "INTERNAL", message: "Request failed" },
		});
	});

	it("hands an opened cloud file's bytes over instead of copying them", async () => {
		const data = new Uint8Array([1, 2, 3]).buffer;
		bridge.handlers["cloud.open"] = () => ({ id: "f1", name: "a.bin", data });
		const page = connect();
		page.request(1, "cloud.open", { id: "f1" });
		const answer = await page.answerTo(1);
		expect(answer).toMatchObject({ ok: true, result: { id: "f1", name: "a.bin" } });
		const sent = answer?.ok === true ? (answer.result as { data: ArrayBuffer }).data : undefined;
		expect(new Uint8Array(sent ?? new ArrayBuffer(0))).toEqual(new Uint8Array([1, 2, 3]));
		expect(data.byteLength).toBe(0);
	});

	it("cancels the dialogs the app asked for when the session ends, and no others", async () => {
		const session = bridge.session as ModalOwner;
		const request = { ...DIALOG };
		const fromApp = modalState.open({ kind: "confirm", source: SHELL, request }, session);
		const fromShell = modalState.open({ kind: "confirm", source: SHELL, request });
		host.dispose();
		expect(await fromApp).toBe(false);
		expect(modalState.current()).toMatchObject({ kind: "confirm" });
		modalState.close(true);
		expect(await fromShell).toBe(true);
		expect(await modalState.open({ kind: "confirm", source: SHELL, request }, session)).toBe(false);
	});
});

describe("a file that waits for an app", () => {
	const VIEWER = {
		...TOOL,
		id: "viewer",
		capabilities: ["files.open"],
	} as unknown as ShellTool;
	const file = (name: string) => ({
		name,
		type: "audio/wav",
		data: new ArrayBuffer(2),
		lastModified: 0,
	});
	let frame: HTMLIFrameElement;
	let host: ToolHost | undefined;
	const ports: MessagePort[] = [];

	beforeEach(() => {
		bridge.handlers = {};
		frame = document.createElement("iframe");
		document.body.append(frame);
	});
	afterEach(() => {
		host?.dispose();
		host = undefined;
		handoffState.discard();
		for (const port of ports.splice(0)) port.close();
		document.body.replaceChildren();
	});

	/** Connects the frame's page and collects the files the host tells it of. */
	function connected(tool: ShellTool) {
		host = hostTool(tool, frame, { theme: themeFor("dark"), language: () => "en" });
		const channel = new MessageChannel();
		ports.push(channel.port1, channel.port2);
		const offers: unknown[] = [];
		channel.port1.onmessage = (event) => {
			if (event.data.type === "event" && event.data.name === "files.offered")
				offers.push(event.data.data);
		};
		const event = new Event("message");
		Object.defineProperties(event, {
			data: { value: { protocol: PROTOCOL, version: PROTOCOL_VERSION, type: "connect" } },
			source: { value: frame.contentWindow },
			ports: { value: [channel.port2] },
		});
		window.dispatchEvent(event);
		return offers;
	}

	it("is told to the app when it connects, and when one arrives later", async () => {
		handoffState.offer("viewer", [file("first.wav")]);
		const offers = connected(VIEWER);
		await vi.waitFor(() =>
			expect(offers).toEqual([{ name: "first.wav", type: "audio/wav", count: 1 }]),
		);
		handoffState.offer("viewer", [file("second.wav")]);
		await vi.waitFor(() => expect(offers).toHaveLength(2));
		expect(offers[1]).toEqual({ name: "second.wav", type: "audio/wav", count: 1 });
	});

	it("of several files is told once with the first and their number, and again for the rest", async () => {
		const offers = connected(VIEWER);
		handoffState.offer("viewer", [file("drums.wav"), file("bass.wav"), file("keys.wav")]);
		await vi.waitFor(() => expect(offers).toHaveLength(1));
		expect(offers[0]).toEqual({ name: "drums.wav", type: "audio/wav", count: 3 });
		expect(handoffState.take("viewer", [".wav"])).toHaveLength(1);
		await vi.waitFor(() => expect(offers).toHaveLength(2));
		expect(offers[1]).toEqual({ name: "bass.wav", type: "audio/wav", count: 2 });
		expect(handoffState.take("viewer", [".wav"], true)).toHaveLength(2);
		await pause();
		expect(offers).toHaveLength(2);
	});

	it("is told once, and not again once the app refused its type", async () => {
		const offers = connected(VIEWER);
		handoffState.offer("viewer", [file("notes.wav")]);
		await vi.waitFor(() => expect(offers).toHaveLength(1));
		expect(handoffState.take("viewer", [".pdf"])).toEqual([]);
		expect(handoffState.waitingFor("viewer")?.rejected).toBe(true);
		await pause();
		expect(offers).toHaveLength(1);
	});

	it("is not told to another app, to one that opens no files, or after the session ended", async () => {
		const offers = connected(VIEWER);
		handoffState.offer("editor", [file("other.wav")]);
		await pause();
		expect(offers).toEqual([]);
		host?.dispose();
		handoffState.offer("viewer", [file("late.wav")]);
		await pause();
		expect(offers).toEqual([]);

		handoffState.offer("example", [file("mine.wav")]);
		const silent = connected(TOOL);
		await pause();
		expect(silent).toEqual([]);
	});
});

describe("transfer lists", () => {
	const buffer = () => new ArrayBuffer(2);

	it("hold the buffers of results that are built fresh for the app", () => {
		const read = buffer();
		expect(transferList("storage.scratch.read", read)).toEqual([read]);
		const [first, second] = [buffer(), buffer()];
		expect(transferList("files.open", [{ data: first }, { data: second }])).toEqual([
			first,
			second,
		]);
		const cloud = buffer();
		expect(transferList("cloud.open", { id: "f1", data: cloud })).toEqual([cloud]);
	});

	it("are empty for a missing result and for every other call", () => {
		expect(transferList("cloud.open", null)).toEqual([]);
		expect(transferList("storage.scratch.read", null)).toEqual([]);
		expect(transferList("files.open", [])).toEqual([]);
		expect(transferList("cloud.list", [{ data: buffer() }])).toEqual([]);
		expect(transferList("cloud.save", { data: buffer() })).toEqual([]);
	});
});

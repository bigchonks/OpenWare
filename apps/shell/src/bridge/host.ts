import type { Theme } from "@openware/tool-sdk";
import {
	createDispatcher,
	type Dispatcher,
	type EventMessage,
	isConnectMessage,
	isRequestMessage,
	type Method,
	PROTOCOL_VERSION,
	type ReadyMessage,
	type ResponseMessage,
} from "@openware/tool-sdk/protocol";
import { createEffect, createRoot } from "solid-js";
import type { ShellTool } from "../releases.ts";
import { type Handoff, handoffState } from "../services/handoff.ts";
import { listMicrophones, stopRecording, watchMicrophones } from "../services/microphone.ts";
import { type ModalOwner, modalState } from "../services/modal.ts";
import { endPrinting } from "../services/print.ts";
import { type AppCalls, createAppCalls } from "./app-calls.ts";
import { createHandlers } from "./handlers.ts";
import { NO_SESSION, type SessionLink, type TellApp } from "./session-link.ts";

/** The requests one app may have in flight; more are refused until one is answered. */
export const MAX_PENDING = 32;
// Results built from fresh buffers, which the shell can hand over without copying.
const TRANSFERABLE: ReadonlySet<string> = new Set<Method>([
	"files.open",
	"storage.scratch.read",
	"cloud.open",
]);

const dataOf = (file: unknown): Transferable[] =>
	typeof file === "object" && file !== null && "data" in file && file.data instanceof ArrayBuffer
		? [file.data]
		: [];

/** The buffers of a result to hand over: the result itself, or the `data` of its file or files. */
export function transferList(method: string, result: unknown): Transferable[] {
	if (!TRANSFERABLE.has(method)) return [];
	if (result instanceof ArrayBuffer) return [result];
	return Array.isArray(result) ? result.flatMap(dataOf) : dataOf(result);
}

export interface ToolHost {
	setLanguage(language: string): void;
	dispose(): void;
}

function serve(port: MessagePort, dispatch: Dispatcher, calls: AppCalls): void {
	let pending = 0;
	port.onmessage = async (event: MessageEvent<unknown>) => {
		const message = event.data;
		if (calls.settle(message) || !isRequestMessage(message)) return;
		const reply = (response: ResponseMessage, transfer: Transferable[] = []) =>
			port.postMessage(response, transfer);
		const refuse = (code: "UNAVAILABLE" | "INTERNAL", text: string) =>
			reply({ type: "response", id: message.id, ok: false, error: { code, message: text } });
		if (pending >= MAX_PENDING) return refuse("UNAVAILABLE", "Too many requests in flight");
		pending += 1;
		const outcome = await dispatch(message.method, message.params);
		pending -= 1;
		if (!outcome.ok) return reply({ type: "response", id: message.id, ...outcome });
		try {
			reply(
				{ type: "response", id: message.id, ...outcome },
				transferList(message.method, outcome.result),
			);
		} catch {
			// A result that cannot be posted must still settle the app's call.
			refuse("INTERNAL", "Request failed");
		}
	};
}

export interface HostOptions {
	/** The app's page connected. */
	connected?: () => void;
	/** A second page connected from the frame, so the frame left the app's page. */
	navigated?: () => void;
	/** The session the app runs in. */
	session?: SessionLink;
}

/** How the shell looks while the tool runs: its theme and the language its apps are shown in. */
export interface Shown {
	theme: Theme;
	language: () => string;
}

/** Tells an app that may record of microphones that come and go. Returns what ends it, and a recording too. */
function tellMicrophones(
	tool: ShellTool,
	owner: ModalOwner,
	send: (name: EventMessage["name"], data: unknown) => void,
): () => void {
	if (!tool.capabilities.includes("audio.record")) return () => {};
	const stop = watchMicrophones(() => {
		void listMicrophones().then((found) => send("audio.microphones.changed", found));
	});
	return () => {
		stop();
		stopRecording(owner);
	};
}

function readyMessage(tool: ShellTool, shown: Shown): ReadyMessage {
	return {
		type: "ready",
		version: PROTOCOL_VERSION,
		toolId: tool.id,
		capabilities: [...tool.capabilities],
		theme: tool.capabilities.includes("ui.theme") ? shown.theme : null,
		language: shown.language(),
	};
}

/**
 * Accepts the bridge connection of one tool frame. The frame has an opaque origin, so it is
 * identified by its window object, never by event.origin. That window stays the same when the frame
 * navigates, so only the first connection is served: a later one comes from another page, which
 * must not get this app's capabilities, files or handoff.
 */
export function hostTool(
	tool: ShellTool,
	frame: HTMLIFrameElement,
	shown: Shown,
	events: HostOptions = {},
): ToolHost {
	const link = events.session ?? NO_SESSION;
	const session: ModalOwner = {};
	const dispatch = createDispatcher({
		capabilities: tool.capabilities,
		telemetryEvents: tool.telemetryEvents,
		handlers: createHandlers(tool, session, link, (...event) => void send(...event)),
	});
	const opensFiles = tool.capabilities.includes("files.open");
	let port: MessagePort | undefined;
	const calls = createAppCalls((message) => port?.postMessage(message));
	let offered: Handoff | null = null;

	/** Tells the app of the files that wait for it, once each time other files wait. */
	function offer(waiting: Handoff | null): void {
		if (port === undefined || !opensFiles || waiting === null) return;
		if (waiting.target !== tool.id || waiting.rejected || waiting === offered) return;
		const [first] = waiting.files;
		if (first === undefined) return;
		offered = waiting;
		send("files.offered", { name: first.name, type: first.type, count: waiting.files.length });
	}
	const send = (name: EventMessage["name"], data: unknown) =>
		port?.postMessage({ type: "event", name, data } satisfies EventMessage);
	const tell: TellApp = {
		change: (change) => void send("session.state.changed", change),
		people: (people) => void send("session.people.changed", people),
	};
	const stopOffering = createRoot((stop) => {
		createEffect(() => {
			const waiting = handoffState.pending();
			if (link.shown()) offer(waiting);
		});
		return stop;
	});

	const stopListening = tellMicrophones(tool, session, send);

	function onMessage(event: MessageEvent<unknown>): void {
		if (event.source === null || event.source !== frame.contentWindow) return;
		const offered = event.ports[0];
		if (!isConnectMessage(event.data) || offered === undefined) return;
		if (port !== undefined) {
			offered.close();
			dispose();
			events.navigated?.();
			return;
		}
		port = offered;
		serve(port, dispatch, calls);
		port.postMessage(readyMessage(tool, shown));
		if (link.shown()) offer(handoffState.pending());
		link.connected(event.data.calls === true ? calls.ask : null);
		if (tool.capabilities.includes("session.live")) link.follows?.(tell);
		events.connected?.();
	}

	/** Ends the session: no more connections or answers, and the dialogs the app asked for go. */
	function dispose(): void {
		window.removeEventListener("message", onMessage);
		stopOffering();
		stopListening();
		if (port !== undefined) {
			link.connected(undefined);
			link.follows?.(undefined);
		}
		calls.end();
		port?.close();
		modalState.cancelFor(session);
		endPrinting(session);
	}

	window.addEventListener("message", onMessage);
	return {
		setLanguage(next) {
			send("ui.language.changed", next);
		},
		dispose,
	};
}

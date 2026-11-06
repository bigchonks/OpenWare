import type { Theme } from "@suite/tool-sdk";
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
} from "@suite/tool-sdk/protocol";
import type { ShellTool } from "../releases.ts";
import { createHandlers } from "./handlers.ts";

const MAX_PENDING = 32;
// Results built from fresh buffers, which the shell can hand over without copying.
const TRANSFERABLE: ReadonlySet<string> = new Set<Method>(["files.open", "storage.scratch.read"]);

function transferList(method: string, result: unknown): Transferable[] {
	if (!TRANSFERABLE.has(method)) return [];
	if (result instanceof ArrayBuffer) return [result];
	if (Array.isArray(result)) return result.map((file: { data: ArrayBuffer }) => file.data);
	return [];
}

export interface ToolHost {
	setTheme(theme: Theme): void;
	dispose(): void;
}

function serve(port: MessagePort, dispatch: Dispatcher): void {
	let pending = 0;
	port.onmessage = async (event: MessageEvent<unknown>) => {
		const message = event.data;
		if (!isRequestMessage(message)) return;
		const reply = (response: ResponseMessage, transfer: Transferable[] = []) =>
			port.postMessage(response, transfer);
		if (pending >= MAX_PENDING) {
			const error = { code: "UNAVAILABLE" as const, message: "Too many requests in flight" };
			return reply({ type: "response", id: message.id, ok: false, error });
		}
		pending += 1;
		const outcome = await dispatch(message.method, message.params);
		pending -= 1;
		if (outcome.ok) {
			reply(
				{ type: "response", id: message.id, ...outcome },
				transferList(message.method, outcome.result),
			);
		} else {
			reply({ type: "response", id: message.id, ...outcome });
		}
	};
}

export interface HostEvents {
	/** The app's page connected. */
	connected?: () => void;
	/** A second page connected from the frame, so the frame left the app's page. */
	navigated?: () => void;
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
	theme: () => Theme,
	events: HostEvents = {},
): ToolHost {
	const dispatch = createDispatcher({
		capabilities: tool.capabilities,
		telemetryEvents: tool.telemetryEvents,
		handlers: createHandlers(tool),
	});
	const themed = tool.capabilities.includes("ui.theme");
	let port: MessagePort | undefined;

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
		serve(port, dispatch);
		const ready: ReadyMessage = {
			type: "ready",
			version: PROTOCOL_VERSION,
			toolId: tool.id,
			capabilities: [...tool.capabilities],
			theme: themed ? theme() : null,
		};
		port.postMessage(ready);
		events.connected?.();
	}

	function dispose(): void {
		window.removeEventListener("message", onMessage);
		port?.close();
	}

	window.addEventListener("message", onMessage);
	return {
		setTheme(next) {
			if (!themed || port === undefined) return;
			const message: EventMessage = { type: "event", name: "ui.theme.changed", data: next };
			port.postMessage(message);
		},
		dispose,
	};
}

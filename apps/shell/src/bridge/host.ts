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
import type { RegisteredTool } from "../registry.ts";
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

/**
 * Accepts bridge connections from one tool frame. The frame has an opaque origin, so it is
 * identified by its window object, never by event.origin.
 */
export function hostTool(
	tool: RegisteredTool,
	frame: HTMLIFrameElement,
	theme: () => Theme,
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
		port?.close();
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
	}

	window.addEventListener("message", onMessage);
	return {
		setTheme(next) {
			if (!themed || port === undefined) return;
			const message: EventMessage = { type: "event", name: "ui.theme.changed", data: next };
			port.postMessage(message);
		},
		dispose() {
			window.removeEventListener("message", onMessage);
			port?.close();
			port = undefined;
		},
	};
}

import { OpenwareError } from "./errors.ts";
import type {
	AnswerMessage,
	CallMessage,
	EventMap,
	EventName,
	Method,
	Params,
	ReadyMessage,
	RequestMessage,
	Result,
	ShellMessage,
} from "./protocol.ts";
import { isShellMessage } from "./protocol.ts";

export interface Transport {
	request<M extends Method>(method: M, params: Params<M>): Promise<Result<M>>;
	on<E extends EventName>(name: E, listener: (data: EventMap[E]) => void): () => void;
}

export interface PortTransportOptions {
	timeoutMs?: number;
	/** Answers a call of the shell's assistant. */
	answer?: (call: CallMessage) => Promise<AnswerMessage>;
}

const DEFAULT_TIMEOUT_MS = 60_000;
/** Calls that wait for the user or transfer a whole file, which no fixed limit fits. */
const UNTIMED: ReadonlySet<Method> = new Set([
	"files.open",
	"files.save",
	"files.send",
	"files.print",
	"ui.dialog",
	"cloud.open",
	"cloud.save",
]);

interface Pending {
	resolve: (value: unknown) => void;
	reject: (error: OpenwareError) => void;
	timer: ReturnType<typeof setTimeout> | undefined;
}

export interface PortTransport extends Transport {
	ready: Promise<ReadyMessage>;
	close(): void;
}

export function createPortTransport(
	port: MessagePort,
	options: PortTransportOptions = {},
): PortTransport {
	const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
	const pending = new Map<number, Pending>();
	const listeners = new Map<EventName, Set<(data: never) => void>>();
	let nextId = 1;
	let resolveReady: (message: ReadyMessage) => void = () => {};
	const ready = new Promise<ReadyMessage>((resolve) => {
		resolveReady = resolve;
	});

	async function reply(message: CallMessage): Promise<void> {
		if (options.answer !== undefined) port.postMessage(await options.answer(message));
	}

	function settle(message: ShellMessage): void {
		if (message.type === "call") {
			void reply(message);
			return;
		}
		if (message.type === "ready") {
			resolveReady(message);
			return;
		}
		if (message.type === "event") {
			for (const listener of listeners.get(message.name) ?? []) listener(message.data as never);
			return;
		}
		const entry = pending.get(message.id);
		if (entry === undefined) return;
		pending.delete(message.id);
		clearTimeout(entry.timer);
		if (message.ok) entry.resolve(message.result);
		else entry.reject(OpenwareError.fromWire(message.error));
	}

	port.onmessage = (event: MessageEvent<unknown>) => {
		if (isShellMessage(event.data)) settle(event.data);
	};

	return {
		ready,
		request(method, params) {
			const id = nextId++;
			const message: RequestMessage = { type: "request", id, method, params };
			return new Promise((resolve, reject) => {
				const timer = UNTIMED.has(method)
					? undefined
					: setTimeout(() => {
							pending.delete(id);
							reject(
								new OpenwareError("TIMEOUT", `${method} did not answer within ${timeoutMs} ms`),
							);
						}, timeoutMs);
				pending.set(id, { resolve: resolve as (value: unknown) => void, reject, timer });
				port.postMessage(message);
			});
		},
		on(name, listener) {
			const set = listeners.get(name) ?? new Set();
			set.add(listener as (data: never) => void);
			listeners.set(name, set);
			return () => set.delete(listener as (data: never) => void);
		},
		close() {
			for (const entry of pending.values()) {
				clearTimeout(entry.timer);
				entry.reject(new OpenwareError("UNAVAILABLE", "The bridge was closed"));
			}
			pending.clear();
			port.close();
		},
	};
}

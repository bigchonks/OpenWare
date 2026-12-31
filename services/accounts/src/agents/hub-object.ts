import { PING, PONG } from "@openware/platform/live-messages";
import { Hub, type HubStorage, type Page } from "./hub.ts";
import { serveHub } from "./serve-hub.ts";

/** A WebSocket the runtime holds for the object, also while it sleeps. */
interface HeldSocket {
	send(message: string): void;
	close(code: number, reason: string): void;
	serializeAttachment(value: unknown): void;
	deserializeAttachment(): unknown;
}

export interface HubState {
	storage: HubStorage;
	acceptWebSocket(socket: HeldSocket): void;
	getWebSockets(): HeldSocket[];
	setWebSocketAutoResponse(pair: unknown): void;
}

declare const WebSocketPair: new () => { 0: HeldSocket; 1: HeldSocket };
declare const WebSocketRequestResponsePair: new (request: string, response: string) => unknown;

/** A page behind a socket. A socket that closed on its own is no problem: its close event follows. */
function pageOf(socket: HeldSocket, id: string): Page {
	const quietly = (action: () => void) => {
		try {
			action();
		} catch {
			// It closed already.
		}
	};
	return {
		id,
		send: (message) => quietly(() => socket.send(message)),
		close: (code, reason) => quietly(() => socket.close(code, reason)),
	};
}

/** The Durable Object of one account's hub. It sleeps while no AI app asks for anything. */
export class HubObject {
	private readonly state: HubState;
	private readonly hub: Hub;
	private readonly ready: Promise<unknown>;

	constructor(state: HubState) {
		this.state = state;
		this.hub = new Hub(state.storage);
		state.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
		const held = state.getWebSockets().flatMap((socket) => {
			const id = socket.deserializeAttachment();
			return typeof id === "string" ? [this.hub.join(pageOf(socket, id), true)] : [];
		});
		this.ready = Promise.all(held);
	}

	async fetch(request: Request): Promise<Response> {
		await this.ready;
		if (new URL(request.url).pathname !== "/join") return serveHub(this.hub, request);
		const { 0: page, 1: held } = new WebSocketPair();
		this.state.acceptWebSocket(held);
		const id = crypto.randomUUID();
		held.serializeAttachment(id);
		await this.hub.join(pageOf(held, id));
		return new Response(null, { status: 101, webSocket: page } as ResponseInit);
	}

	async webSocketMessage(socket: HeldSocket, message: string | ArrayBuffer): Promise<void> {
		await this.ready;
		this.hub.hear(
			String(socket.deserializeAttachment()),
			typeof message === "string" ? message : "",
		);
	}

	async webSocketClose(socket: HeldSocket): Promise<void> {
		await this.ready;
		this.hub.leave(String(socket.deserializeAttachment()));
	}

	webSocketError(socket: HeldSocket): Promise<void> {
		return this.webSocketClose(socket);
	}

	async alarm(): Promise<void> {
		await this.hub.files.sweep();
	}
}

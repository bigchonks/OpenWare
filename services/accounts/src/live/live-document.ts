import { CLOSED, type LivePerson, PING, PONG, ROOM_SIZE } from "@openware/platform/live-messages";
import postgres from "postgres";
import type { AccountStore as Store } from "../store.ts";
import { AccountStore } from "../store.ts";
import type { UserFiles } from "../user-files.ts";
import { accountKeeper, type PositionStorage } from "./keeper.ts";
import { type Peer, Room } from "./room.ts";
import { DOCUMENT, GUEST, type Guest, OWNER } from "./rooms.ts";

/** A WebSocket the runtime holds for the object, also while it sleeps. */
interface HeldSocket {
	send(message: string): void;
	close(code: number, reason: string): void;
	serializeAttachment(value: unknown): void;
	deserializeAttachment(): unknown;
}

export interface ObjectState {
	storage: PositionStorage;
	acceptWebSocket(socket: HeldSocket): void;
	getWebSockets(): HeldSocket[];
	setWebSocketAutoResponse(pair: unknown): void;
}

declare const WebSocketPair: new () => { 0: HeldSocket; 1: HeldSocket };
declare const WebSocketRequestResponsePair: new (request: string, response: string) => unknown;

const DOCUMENT_KEY = "document";

/**
 * The Durable Object of one document's live room. It sleeps while everyone in it is quiet, and the
 * runtime keeps their connections; what they need to go on is on each connection.
 */
export class LiveDocument {
	private readonly state: ObjectState;
	private readonly databaseUrl: string;
	private readonly files: () => Promise<UserFiles>;
	private room: Room | undefined;

	constructor(state: ObjectState, databaseUrl: string, files: () => Promise<UserFiles>) {
		this.state = state;
		this.databaseUrl = databaseUrl;
		this.files = files;
		state.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
	}

	async fetch(request: Request): Promise<Response> {
		const id = request.headers.get(DOCUMENT) ?? "";
		const room = await this.open(id);
		const what = new URL(request.url).pathname.slice(1);
		if (what === "busy") return new Response(String(room.size > 0));
		if (what === "access-changed") room.accessChanged(OWNER);
		if (what === "gone") room.gone();
		if (what !== "join") return new Response("ok");
		const guest = JSON.parse(decodeURIComponent(request.headers.get(GUEST) ?? "null")) as Guest;
		return this.join(room, guest);
	}

	async webSocketMessage(socket: HeldSocket, message: string | ArrayBuffer): Promise<void> {
		const room = await this.open();
		const { id } = socket.deserializeAttachment() as LivePerson;
		await room.message(id, typeof message === "string" ? message : "");
	}

	async webSocketClose(socket: HeldSocket): Promise<void> {
		const room = await this.open();
		await room.leave((socket.deserializeAttachment() as LivePerson).id);
	}

	webSocketError(socket: HeldSocket): Promise<void> {
		return this.webSocketClose(socket);
	}

	/** The room, with everyone who was in it before the object slept. */
	private async open(document?: string): Promise<Room> {
		if (this.room !== undefined) return this.room;
		const known = (await this.state.storage.get(DOCUMENT_KEY)) as string | undefined;
		const id = known ?? document ?? "";
		if (known === undefined) await this.state.storage.put(DOCUMENT_KEY, id);
		const files = await this.files();
		if (this.room !== undefined) return this.room;
		const room = new Room(
			accountKeeper(id, this.state.storage, files, (work) => this.withStore(work)),
		);
		for (const socket of this.state.getWebSockets()) {
			const person = socket.deserializeAttachment() as LivePerson | null;
			if (person !== null) room.join(this.peer(socket, person), true);
		}
		this.room = room;
		return room;
	}

	private async withStore<T>(work: (store: Store) => Promise<T>): Promise<T> {
		const sql = postgres(this.databaseUrl, { max: 1, fetch_types: false });
		try {
			return await work(new AccountStore(sql));
		} finally {
			await sql.end();
		}
	}

	private peer(socket: HeldSocket, person: LivePerson): Peer {
		return {
			...person,
			send(message) {
				try {
					socket.send(message);
				} catch {
					// It closed, and its close event follows.
				}
			},
			close: (code, reason) => {
				try {
					socket.close(code, reason);
				} catch {
					// It closed already.
				}
				void this.room?.leave(person.id);
			},
		};
	}

	private join(room: Room, guest: Guest): Response {
		const { 0: page, 1: held } = new WebSocketPair();
		this.state.acceptWebSocket(held);
		if (room.size >= ROOM_SIZE) held.close(CLOSED.full, "Too many people have it open");
		else {
			const colour = room.colourFor(guest.person);
			const person: LivePerson = { id: crypto.randomUUID(), ...guest, colour };
			held.serializeAttachment(person);
			room.join(this.peer(held, person));
		}
		return new Response(null, { status: 101, webSocket: page } as ResponseInit);
	}
}

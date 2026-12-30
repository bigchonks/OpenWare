import type { ShareRole } from "@openware/platform/live-messages";

/** What a room calls the owner's pages, whose access never changes. */
export const OWNER = "owner";

export interface Guest {
	person: string;
	name: string;
	role: ShareRole;
}

/** The live rooms of documents, each on its own, wherever they run. */
export interface Rooms {
	/** Connects the request's WebSocket to the document's room. */
	join(request: Request, id: string, guest: Guest): Promise<Response>;
	/** Whether anyone is in the room. */
	busy(id: string): Promise<boolean>;
	/** Has everyone but the owner connect again, as what they may do changed. */
	accessChanged(id: string): Promise<void>;
	/** Ends the room of a document that is deleted. */
	gone(id: string): Promise<void>;
}

/** The part of a Durable Object namespace that is used here. */
export interface RoomNamespace {
	idFromName(name: string): unknown;
	get(id: never): { fetch(request: Request): Promise<Response> };
}

export const GUEST = "X-Openware-Guest";
export const DOCUMENT = "X-Openware-Document";

/** The rooms as Durable Objects, one for each document. */
export function durableRooms(namespace: RoomNamespace): Rooms {
	const room = (id: string) => namespace.get(namespace.idFromName(id) as never);
	const ask = (id: string, what: string) =>
		room(id).fetch(new Request(`https://room/${what}`, { headers: { [DOCUMENT]: id } }));
	return {
		join(request, id, guest) {
			const passed = new Request("https://room/join", request);
			passed.headers.set(DOCUMENT, id);
			passed.headers.set(GUEST, encodeURIComponent(JSON.stringify(guest)));
			passed.headers.delete("Cookie");
			return room(id).fetch(passed);
		},
		busy: async (id) => (await (await ask(id, "busy")).text()) === "true",
		async accessChanged(id) {
			await ask(id, "access-changed");
		},
		async gone(id) {
			await ask(id, "gone");
		},
	};
}

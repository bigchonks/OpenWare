/** The accounts' hubs, wherever they run. */
export interface Hubs {
	/** Asks a hub something, and gives its answer. */
	ask<T>(userId: string, what: string, body?: Record<string, unknown>): Promise<T>;
	/** Passes a request on as it is, for a WebSocket or a file. */
	pass(userId: string, what: string, request: Request): Promise<Response>;
}

/** The part of a Durable Object namespace that is used here. */
export interface HubNamespace {
	idFromName(name: string): unknown;
	get(id: never): { fetch(request: Request): Promise<Response> };
}

export function hubsOver(
	hub: (userId: string) => { fetch(request: Request): Promise<Response> },
): Hubs {
	return {
		async ask(userId, what, body = {}) {
			const init = { method: "POST", body: JSON.stringify(body) };
			const response = await hub(userId).fetch(new Request(`https://hub/${what}`, init));
			if (!response.ok) throw new Error(`The hub answered ${what} with ${response.status}`);
			return (await response.json()) as never;
		},
		pass(userId, what, request) {
			const passed = new Request(`https://hub/${what}`, request);
			passed.headers.delete("Cookie");
			passed.headers.delete("Authorization");
			return hub(userId).fetch(passed);
		},
	};
}

/** The hubs as Durable Objects, one for each account. */
export const durableHubs = (namespace: HubNamespace): Hubs =>
	hubsOver((userId) => namespace.get(namespace.idFromName(userId) as never));

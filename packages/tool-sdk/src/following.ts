import type { Openware } from "./client.ts";
import { mergeStates } from "./merge/index.ts";
import type { Transport } from "./transport.ts";
import type { FollowedDocument, JsonValue, SessionChange, SessionSave } from "./types.ts";

/** How often the document is read again when it changed while a change was taken in. */
const TRIES = 20;

const same = (a: JsonValue, b: JsonValue) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Merges a change into the document. Both were made from `base`. */
async function takeIn(to: FollowedDocument, change: SessionChange, base: JsonValue): Promise<void> {
	for (let left = TRIES; left > 0; left -= 1) {
		const mine = await to.current();
		const merged = change.viewing ? change.state : mergeStates(base, mine, change.state);
		if (same(merged, mine) || (await to.apply(merged, mine))) return;
	}
	throw new Error("The document did not stay as it was for long enough");
}

/**
 * Keeps an app's document up to date with the one other people change. A save says which version it
 * was made from, and the shell sends on only those made from the latest, so whatever anyone changes
 * is merged here, in one place, before it is sent.
 */
export function createFollowing(
	transport: Transport,
): Pick<Openware["session"], "save" | "follow"> {
	/** The version the app has taken in, as everyone has it. */
	let followed: { version: number; state: JsonValue } | undefined;
	let document: FollowedDocument | undefined;
	const waiting: SessionChange[] = [];
	let working = false;
	/** While a change is merged in, a save would be of neither version. It is made up for after. */
	let merging = false;
	let missed: { title?: string } | undefined;
	let sent = 0;

	async function send(state: JsonValue, title?: string): Promise<void> {
		const request: SessionSave = { state };
		if (title !== undefined) request.title = title;
		if (followed !== undefined) request.version = followed.version;
		sent += 1;
		await transport.request("session.state.save", request);
	}

	async function save(state: JsonValue, title?: string): Promise<void> {
		if (!merging) return send(state, title);
		missed = title === undefined ? { ...missed } : { title };
	}

	/** Sends what the document has beyond the shared one, unless a save just did. */
	async function sendRest(from: FollowedDocument, title?: string): Promise<void> {
		const before = sent;
		const now = await from.current();
		if (sent === before && followed !== undefined && !same(now, followed.state))
			await send(now, title);
	}

	async function next(to: FollowedDocument, change: SessionChange): Promise<void> {
		if (change.own) {
			followed = change;
			return;
		}
		merging = true;
		try {
			await takeIn(to, change, change.base ?? followed?.state ?? change.state);
		} catch (error) {
			// Two changes that do not go together. Everyone else has this document, so it is shown.
			console.error("The document was replaced by the shared one:", error);
			await to.apply(change.state, await to.current());
		} finally {
			merging = false;
		}
		followed = change;
		const title = missed?.title;
		missed = undefined;
		if (!change.viewing) await sendRest(to, title);
	}

	async function work(): Promise<void> {
		if (working) return;
		working = true;
		while (document !== undefined) {
			const change = waiting.shift();
			if (change === undefined) break;
			const later = waiting[0];
			if (!change.own && later?.own === false) {
				// The later one has this one in it.
				if (change.base !== undefined) waiting[0] = { ...later, base: change.base };
				continue;
			}
			await next(document, change).catch((error: unknown) =>
				console.error("A change of the shared document was not taken in:", error),
			);
		}
		working = false;
	}

	transport.on("session.state.changed", (change) => {
		waiting.push(change);
		void work();
	});

	return {
		save: (state, options = {}) => save(state, options.title),
		follow(followedDocument) {
			document = followedDocument;
			void work();
			return () => {
				if (document === followedDocument) document = undefined;
			};
		},
	};
}

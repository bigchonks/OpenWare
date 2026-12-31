import type { Openware } from "./client.ts";
import type { Transport } from "./transport.ts";
import type { JsonValue, OtherPerson } from "./types.ts";

/** Tells other people where this one is in the shared document, and this one where they are. */
export function createPeople(
	transport: Transport,
	afterChanges: (action: () => void) => void,
): Pick<Openware["session"], "showPlace" | "onPeople"> {
	const listeners = new Set<(people: readonly OtherPerson[]) => void>();
	let people: readonly OtherPerson[] = [];
	let shown = "null";
	transport.on("session.people.changed", (now) => {
		// Where they are is a place in the document with every change that came before.
		afterChanges(() => {
			people = now;
			for (const listener of listeners) listener(people);
		});
	});
	return {
		showPlace(place: JsonValue) {
			const text = JSON.stringify(place);
			if (text === shown) return;
			shown = text;
			// Only others see it, so a page of Openware that does not know it yet loses nothing.
			transport.request("session.place.show", { place }).catch(() => {});
		},
		onPeople(listener) {
			listeners.add(listener);
			listener(people);
			return () => listeners.delete(listener);
		},
	};
}

import type { JsonValue, Openware } from "@openware/tool-sdk";
import { type Accessor, createSignal } from "solid-js";

/** What a session of the example holds: the inspected files, and the notes once there are any. */
interface ExampleDocument {
	readonly inspected: JsonValue;
	readonly notes?: string;
}

export interface SharedDocument {
	/** The document as it is now. A change makes another one, so two are the same only when equal by ===. */
	now: Accessor<ExampleDocument>;
	/** The document the session was saved with, or null for a new session. It is read once. */
	load(): Promise<ExampleDocument | null>;
	/** Shows parts of the document that are not worth a session of their own yet. */
	show(parts: Partial<ExampleDocument>): void;
	/** Changes parts of the document and saves it, under `title` when there is one. */
	change(parts: Partial<ExampleDocument>, title?: string): Promise<void>;
}

/** Reads a session's state. Anything that is not one of the example's is an empty document. */
function readDocument(state: JsonValue): ExampleDocument {
	const { inspected = [], notes } =
		typeof state === "object" && state !== null && !Array.isArray(state) ? state : {};
	return typeof notes === "string" ? { inspected, notes } : { inspected };
}

const documents = new WeakMap<Openware, SharedDocument>();

/**
 * The session's one document, which every feature reads and changes. People who share it change it
 * at the same time: Openware merges their changes into what `current` gives, and `apply` shows the
 * result.
 */
export function sharedDocument(openware: Openware): SharedDocument {
	const known = documents.get(openware);
	if (known !== undefined) return known;
	const [now, setNow] = createSignal<ExampleDocument>({ inspected: [] });
	let loading: Promise<ExampleDocument | null> | undefined;

	async function start(): Promise<ExampleDocument | null> {
		const saved = await openware.session.load();
		if (saved !== null) setNow(readDocument(saved));
		openware.session.follow({
			current: () => ({ ...now() }),
			apply(state, current) {
				if (JSON.stringify(current) !== JSON.stringify(now())) return false;
				setNow(readDocument(state));
				return true;
			},
		});
		return saved === null ? null : now();
	}

	const document: SharedDocument = {
		now,
		load() {
			loading ??= start();
			return loading;
		},
		show(parts) {
			setNow((before) => ({ ...before, ...parts }));
		},
		async change(parts, title) {
			document.show(parts);
			await openware.session.save({ ...now() }, title === undefined ? {} : { title });
		},
	};
	documents.set(openware, document);
	return document;
}

import type { Message } from "@openware/platform/assistant";
import { settle, type Turn } from "./transcript.ts";

const STORAGE_KEY = "openware.assistant";
const STOPPED = "The person stopped this before it was done.";

/** What a tab keeps of its conversation, so that a reload does not lose it. */
export interface Kept {
	turns: Turn[];
	/** The messages the model gets. */
	history: Message[];
	/** The documents the assistant made. */
	made: string[];
	/** The conversation has gone on beside a document. */
	moved: boolean;
}

export type KeptIn = Pick<Storage, "getItem" | "setItem" | "removeItem"> | undefined;

/**
 * The messages with an answer to every call, which the model's endpoint asks for: a call that was
 * stopped is answered with that.
 */
export function whole(history: readonly Message[]): Message[] {
	const last = history.findLastIndex((message) => message.role === "assistant");
	const message = history[last];
	if (message?.role !== "assistant") return [...history];
	const answered = new Set(
		history.slice(last + 1).flatMap((entry) => (entry.role === "tool" ? [entry.id] : [])),
	);
	const missing = message.calls.filter((call) => !answered.has(call.id));
	return [
		...history,
		...missing.map(({ id }) => ({ role: "tool" as const, id, text: STOPPED, failed: true })),
	];
}

/** The kept conversation as it is after a reload: nothing in it goes on by itself. */
export function restored(storage: KeptIn): Kept {
	const none: Kept = { turns: [], history: [], made: [], moved: false };
	try {
		const kept = JSON.parse(storage?.getItem(STORAGE_KEY) ?? "null") as Kept | null;
		if (kept === null) return none;
		kept.turns.forEach(settle);
		return { ...kept, history: whole(kept.history) };
	} catch {
		return none;
	}
}

/** Keeps the conversation, or forgets it when there is none. */
export function keep(storage: KeptIn, kept: Kept | null): void {
	try {
		if (kept === null) storage?.removeItem(STORAGE_KEY);
		else storage?.setItem(STORAGE_KEY, JSON.stringify(kept));
	} catch {
		// Storage can be full or off; the conversation then lasts as long as the page.
	}
}

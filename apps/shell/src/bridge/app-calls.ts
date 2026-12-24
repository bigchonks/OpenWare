import type { AppCall, AppFile } from "@openware/tool-sdk";
import { type CallMessage, isAnswerMessage } from "@openware/tool-sdk/protocol";

/** Asks a running app something for the assistant. Rejects with the app's own words for a problem. */
export type AskApp = (call: AppCall) => Promise<string | AppFile>;

/** Long enough for an export; an app that takes longer hangs. */
export const CALL_TIMEOUT_MS = 180_000;

export interface AppCalls {
	ask: AskApp;
	/** Takes an answer from the app's port. Answers whether the message was one. */
	settle(message: unknown): boolean;
	/** Ends every call still waiting, as the app has gone. */
	end(): void;
}

interface Waiting {
	resolve: (result: string | AppFile) => void;
	reject: (error: Error) => void;
	timer: ReturnType<typeof setTimeout>;
}

/** Calls to one app over its port. */
export function createAppCalls(post: (message: CallMessage) => void): AppCalls {
	const waiting = new Map<number, Waiting>();
	let last = 0;

	function take(id: number): Waiting | undefined {
		const entry = waiting.get(id);
		waiting.delete(id);
		clearTimeout(entry?.timer);
		return entry;
	}

	return {
		ask: (call) =>
			new Promise((resolve, reject) => {
				last += 1;
				const id = last;
				const timer = setTimeout(
					() => take(id)?.reject(new Error("The app did not answer")),
					CALL_TIMEOUT_MS,
				);
				waiting.set(id, { resolve, reject, timer });
				post({ type: "call", id, call });
			}),
		settle(message) {
			if (!isAnswerMessage(message)) return false;
			const entry = take(message.id);
			if (message.ok) entry?.resolve(message.result);
			else entry?.reject(new Error(message.error));
			return true;
		},
		end() {
			for (const id of [...waiting.keys()]) take(id)?.reject(new Error("The app was closed"));
		},
	};
}

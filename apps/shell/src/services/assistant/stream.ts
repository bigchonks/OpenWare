import type { AssistantEvent, AssistantMessage, Message } from "@openware/platform/assistant";
import { account } from "../account.ts";
import { ApiError, api } from "../api.ts";

/** Each line of a response, as it arrives. */
async function* linesOf(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
	const reader = body
		.pipeThrough(new TextDecoderStream() as never)
		.getReader() as ReadableStreamDefaultReader<string>;
	let text = "";
	for (;;) {
		const { done, value } = await reader.read();
		text += value ?? "";
		const lines = text.split("\n");
		text = done ? "" : (lines.pop() ?? "");
		yield* lines.filter((line) => line !== "");
		if (done) return;
	}
}

export interface Answer {
	message: AssistantMessage;
	/** The answer was longer than the model may write at once. */
	cut: boolean;
}

/**
 * Sends the conversation and resolves with the assistant's next message. `onText` hears its text as
 * it is written. Rejects with an ApiError, whose message a person can be shown.
 */
export async function askAssistant(
	messages: readonly Message[],
	signal: AbortSignal,
	onText: (text: string) => void,
): Promise<Answer> {
	const response = await api("POST", "/assistant", {
		body: JSON.stringify({ messages }),
		headers: { "Content-Type": "application/json" },
		signal,
	});
	if (response.body === null) throw new ApiError(0, "UNAVAILABLE", "The assistant did not answer");
	for await (const line of linesOf(response.body)) {
		const event = JSON.parse(line) as AssistantEvent;
		if (event.type === "text") onText(event.text);
		if (event.type === "error") throw new ApiError(502, "UNAVAILABLE", event.message);
		if (event.type === "done") {
			if (event.credits !== undefined) account.setCredits(event.credits);
			return { message: event.message, cut: event.cut };
		}
	}
	throw new ApiError(0, "UNAVAILABLE", "The connection was lost");
}

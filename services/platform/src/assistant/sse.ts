/** The lines of a stream, without their ends, as each one completes. */
async function* linesOf(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
	const decoder = new TextDecoder();
	const reader = body.getReader();
	let text = "";
	try {
		for (let ended = false; !ended; ) {
			const { done, value } = await reader.read();
			ended = done;
			text += done ? `${decoder.decode()}\n` : decoder.decode(value, { stream: true });
			const lines = text.split(/\r\n|\n|\r(?!$)/);
			text = lines.pop() ?? "";
			yield* lines;
		}
	} finally {
		// Ends the request when the reader stops early. A stream that has failed cannot be cancelled.
		await reader.cancel().catch(() => {});
	}
}

/** The JSON of each event of a server-sent event stream. Comments and `[DONE]` are left out. */
export async function* eventsOf(body: ReadableStream<Uint8Array>): AsyncGenerator<unknown> {
	for await (const line of linesOf(body)) {
		const data = line.startsWith("data:") ? line.slice("data:".length).trim() : "";
		if (data !== "" && data !== "[DONE]") yield JSON.parse(data);
	}
}

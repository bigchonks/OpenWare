import type { AssistantMessage, Message, ModelEvent, ModelTool } from "./messages.ts";
import { MAX_TOKENS, type TokensUsed } from "./settings.ts";
import { eventsOf } from "./sse.ts";
import { parsedCall } from "./tool-call.ts";

// The chat completions style, as OpenAI, SayGM, DeepSeek and most others speak it.

type Json = Record<string, unknown>;

/** The field a provider gives its model's thinking in, and takes it back in. */
const THINKING_FIELDS = ["reasoning_content", "reasoning"] as const;

function sent(message: Message): Json {
	if (message.role === "user") return { role: "user", content: message.text };
	if (message.role === "tool")
		return { role: "tool", tool_call_id: message.id, content: message.text };
	const calls = message.calls.map(({ id, name, args }) => ({
		id,
		type: "function",
		function: { name, arguments: JSON.stringify(args) },
	}));
	return {
		role: "assistant",
		content: message.text,
		...(calls.length > 0 ? { tool_calls: calls } : {}),
		...(message.thinking?.api === "openai" ? (message.thinking.content as Json) : {}),
	};
}

export function openaiBody(system: string, messages: Message[], tools: ModelTool[]): Json {
	return {
		messages: [{ role: "system", content: system }, ...messages.map(sent)],
		...(tools.length > 0
			? { tools: tools.map((tool) => ({ type: "function", function: tool })) }
			: {}),
		max_tokens: MAX_TOKENS,
		stream: true,
		stream_options: { include_usage: true },
	};
}

interface CallPart {
	index?: number;
	id?: string;
	function?: { name?: string; arguments?: string };
}

interface Delta {
	content?: string | null;
	tool_calls?: CallPart[];
	reasoning_content?: string | null;
	reasoning?: string | null;
}

interface Chunk {
	choices?: { delta?: Delta; finish_reason?: string | null }[];
	usage?: {
		prompt_tokens?: number;
		completion_tokens?: number;
		prompt_tokens_details?: { cached_tokens?: number };
		prompt_cache_hit_tokens?: number;
	} | null;
	error?: { message?: string };
}

function usedOf(usage: NonNullable<Chunk["usage"]>): TokensUsed {
	const all = usage.prompt_tokens ?? 0;
	const hit = usage.prompt_tokens_details?.cached_tokens ?? usage.prompt_cache_hit_tokens ?? 0;
	const cached = Math.min(hit, all);
	return { input: all - cached, cached, output: usage.completion_tokens ?? 0 };
}

/** The parts of an answer that have arrived. */
class Answer {
	text = "";
	private readonly thinking: Record<string, string> = {};
	private readonly calls: { id: string; name: string; text: string }[] = [];

	/** Takes in what a chunk adds, and gives the events it makes. */
	add(delta: Delta): ModelEvent[] {
		const thought = THINKING_FIELDS.filter((field) => delta[field]);
		for (const field of thought)
			this.thinking[field] = (this.thinking[field] ?? "") + (delta[field] ?? "");
		for (const [at, part] of (delta.tool_calls ?? []).entries()) this.addCall(part, at);
		this.text += delta.content ?? "";
		return [
			...thought.map(() => ({ type: "thinking" as const })),
			...(delta.content ? [{ type: "text" as const, text: delta.content }] : []),
		];
	}

	private addCall(part: CallPart, at: number): void {
		const index = part.index ?? at;
		const call = this.calls[index] ?? { id: "", name: "", text: "" };
		this.calls[index] = {
			id: call.id || (part.id ?? ""),
			name: call.name || (part.function?.name ?? ""),
			text: call.text + (part.function?.arguments ?? ""),
		};
	}

	message(): AssistantMessage {
		const calls = this.calls.filter(Boolean);
		return {
			role: "assistant",
			text: this.text,
			calls: calls.map((call, index) =>
				parsedCall(call.id || `call_${index}`, call.name, call.text),
			),
			...(Object.keys(this.thinking).length > 0
				? { thinking: { api: "openai", content: this.thinking } }
				: {}),
		};
	}

	/** Everything the model wrote, to count when the provider does not. */
	written(): string {
		const calls = this.calls.filter(Boolean).map((call) => call.text);
		return [this.text, ...Object.values(this.thinking), ...calls].join("");
	}
}

export async function* openaiEvents(
	body: ReadableStream<Uint8Array>,
	estimate: (output: string) => TokensUsed,
): AsyncGenerator<ModelEvent> {
	const answer = new Answer();
	let used: TokensUsed | undefined;
	let finish: string | undefined;
	for await (const event of eventsOf(body)) {
		const chunk = event as Chunk;
		if (chunk.error !== undefined) throw new Error(chunk.error.message ?? "The model failed");
		if (chunk.usage) used = usedOf(chunk.usage);
		const choice = chunk.choices?.[0];
		finish = choice?.finish_reason ?? finish;
		if (choice?.delta !== undefined) yield* answer.add(choice.delta);
	}
	if (finish === undefined) throw new Error("The model's answer broke off");
	yield {
		type: "done",
		message: answer.message(),
		used: used ?? estimate(answer.written()),
		cut: finish === "length",
	};
}

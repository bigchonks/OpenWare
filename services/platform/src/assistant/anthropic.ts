import type { AssistantMessage, Message, ModelEvent, ModelTool } from "./messages.ts";
import type { TokensUsed } from "./settings.ts";
import { eventsOf } from "./sse.ts";
import { parsedCall } from "./tool-call.ts";

// Anthropic's Messages API.

type Json = Record<string, unknown>;

const MAX_TOKENS = 16_000;
const CACHED = { cache_control: { type: "ephemeral" } };

function content(message: Message): Json[] {
	if (message.role === "user") return [{ type: "text", text: message.text }];
	if (message.role === "tool")
		return [
			{
				type: "tool_result",
				tool_use_id: message.id,
				content: message.text,
				...(message.failed ? { is_error: true } : {}),
			},
		];
	const thinking =
		message.thinking?.api === "anthropic" ? (message.thinking.content as Json[]) : [];
	return [
		...thinking,
		...(message.text === "" ? [] : [{ type: "text", text: message.text }]),
		...message.calls.map(({ id, name, args }) => ({ type: "tool_use", id, name, input: args })),
	];
}

/** Results of calls and a person's message share the role user, and roles take turns. */
function turns(messages: Message[]): { role: string; content: Json[] }[] {
	const made: { role: string; content: Json[] }[] = [];
	for (const message of messages) {
		const role = message.role === "assistant" ? "assistant" : "user";
		const last = made.at(-1);
		if (last?.role === role) last.content.push(...content(message));
		else made.push({ role, content: content(message) });
	}
	return made.filter((turn) => turn.content.length > 0);
}

export function anthropicBody(system: string, messages: Message[], tools: ModelTool[]): Json {
	return {
		max_tokens: MAX_TOKENS,
		system: [{ type: "text", text: system, ...CACHED }],
		messages: turns(messages),
		...(tools.length > 0
			? {
					tools: tools.map(({ name, description, parameters }) => ({
						name,
						description,
						input_schema: parameters,
					})),
				}
			: {}),
		// Caches the conversation up to its end as well.
		...CACHED,
		stream: true,
	};
}

interface Usage {
	input_tokens?: number;
	cache_creation_input_tokens?: number;
	cache_read_input_tokens?: number;
	output_tokens?: number;
}

interface Block extends Json {
	type: string;
	text?: string;
	thinking?: string;
	signature?: string;
	id?: string;
	name?: string;
}

interface Event {
	type: string;
	index?: number;
	message?: { usage?: Usage };
	content_block?: Block;
	delta?: {
		type?: string;
		text?: string;
		thinking?: string;
		signature?: string;
		partial_json?: string;
		stop_reason?: string;
	};
	usage?: Usage;
	error?: { message?: string };
}

const isThinking = (block: Block) =>
	block.type === "thinking" || block.type === "redacted_thinking";

/** The parts of an answer that have arrived. */
class Answer {
	stop: string | undefined;
	private usage: Usage = {};
	private readonly blocks: Block[] = [];
	/** A tool's input is kept as the text it arrives as. */
	private readonly inputs = new Map<Block, string>();

	/** Takes in one event of the stream, and gives the events it makes. */
	add(event: Event): ModelEvent[] {
		this.usage = { ...this.usage, ...event.message?.usage, ...event.usage };
		this.stop = event.delta?.stop_reason ?? this.stop;
		if (event.type === "content_block_start" && event.content_block !== undefined)
			this.blocks[event.index ?? this.blocks.length] = { ...event.content_block };
		const block = this.blocks[event.index ?? -1];
		if (event.type !== "content_block_delta" || block === undefined || !event.delta) return [];
		this.grow(block, event.delta);
		if (isThinking(block)) return [{ type: "thinking" }];
		return event.delta.text ? [{ type: "text", text: event.delta.text }] : [];
	}

	private grow(block: Block, delta: NonNullable<Event["delta"]>): void {
		for (const field of ["text", "thinking", "signature"] as const) {
			const more = delta[field];
			if (more !== undefined) block[field] = (block[field] ?? "") + more;
		}
		if (delta.partial_json !== undefined)
			this.inputs.set(block, (this.inputs.get(block) ?? "") + delta.partial_json);
	}

	message(): AssistantMessage {
		const held = this.blocks.filter(Boolean);
		const thinking = held.filter(isThinking);
		return {
			role: "assistant",
			text: held.flatMap((block) => (block.type === "text" ? [block.text ?? ""] : [])).join(""),
			calls: held
				.filter((block) => block.type === "tool_use")
				.map((block) => parsedCall(block.id ?? "", block.name ?? "", this.inputs.get(block) ?? "")),
			...(thinking.length > 0 ? { thinking: { api: "anthropic", content: thinking } } : {}),
		};
	}

	/** What the provider counted, or undefined when it did not. */
	used(): TokensUsed | undefined {
		if (this.usage.output_tokens === undefined) return undefined;
		return {
			input: (this.usage.input_tokens ?? 0) + (this.usage.cache_creation_input_tokens ?? 0),
			cached: this.usage.cache_read_input_tokens ?? 0,
			output: this.usage.output_tokens,
		};
	}

	/** Everything the model wrote, to count when the provider does not. */
	written(): string {
		return JSON.stringify(this.blocks) + [...this.inputs.values()].join("");
	}
}

export async function* anthropicEvents(
	body: ReadableStream<Uint8Array>,
	estimate: (output: string) => TokensUsed,
): AsyncGenerator<ModelEvent> {
	const answer = new Answer();
	for await (const raw of eventsOf(body)) {
		const event = raw as Event;
		if (event.type === "error") throw new Error(event.error?.message ?? "The model failed");
		yield* answer.add(event);
	}
	if (answer.stop === undefined) throw new Error("The model's answer broke off");
	yield {
		type: "done",
		message: answer.message(),
		used: answer.used() ?? estimate(answer.written()),
		cut: answer.stop === "max_tokens",
	};
}

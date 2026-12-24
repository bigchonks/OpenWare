import type { Credits } from "../credits.ts";
import type { ModelApi, TokensUsed } from "./settings.ts";

/** A tool the model may call. `parameters` is a JSON schema. */
export interface ModelTool {
	name: string;
	description: string;
	parameters: Record<string, unknown>;
}

export interface ToolCall {
	id: string;
	name: string;
	args: Record<string, unknown>;
	/** What was wrong with the arguments as the model wrote them; `args` is then empty. */
	problem?: string;
}

/** What the model thought before it answered, which it needs back as it gave it. */
export interface Thinking {
	api: ModelApi;
	content: unknown;
}

export type Message =
	| { role: "user"; text: string }
	| { role: "assistant"; text: string; calls: ToolCall[]; thinking?: Thinking }
	| { role: "tool"; id: string; text: string; failed?: boolean };

export type AssistantMessage = Extract<Message, { role: "assistant" }>;

/** What a model's answer is made of, in the order it arrives. `done` is always last. */
export type ModelEvent =
	| { type: "text"; text: string }
	| { type: "thinking" }
	| { type: "done"; message: AssistantMessage; used: TokensUsed; cut: boolean };

/** What the assistant endpoint streams, one JSON object to a line. */
export type AssistantEvent =
	| { type: "text"; text: string }
	| { type: "thinking" }
	| { type: "done"; message: AssistantMessage; cut: boolean; credits?: Credits }
	| { type: "error"; message: string };

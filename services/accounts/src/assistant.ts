import {
	type Asked,
	type AssistantEvent,
	askModel,
	costOf,
	estimateUsed,
	type Message,
	ModelError,
	type ModelEvent,
	mostUsed,
} from "@openware/platform/assistant";
import type { Credits } from "@openware/platform/credits";
import type { EnvironmentConfig } from "@openware/platform/environments";
import { runsInBrowser } from "@openware/platform/release";
import { ASSISTANT_TOOLS, systemPrompt } from "./assistant-prompt.ts";
import { type AccountsContext, limited, signedIn } from "./context.ts";
import { hold } from "./credits.ts";
import { HttpError, readJson } from "./http.ts";

const MAX_BODY = 8 * 1024 * 1024;
const MAX_MESSAGES = 2000;
/** The conversation the model gets; past this, the oldest answers of tools are left out. */
const MAX_CHARACTERS = 600_000;
const LEFT_OUT = "(left out: this conversation has grown long. Ask again if it is still needed)";

const invalid = (message: string) => new HttpError(400, "INVALID_REQUEST", message);

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

function isCall(value: unknown): boolean {
	return (
		isObject(value) &&
		typeof value.id === "string" &&
		typeof value.name === "string" &&
		isObject(value.args)
	);
}

function isMessage(value: unknown): value is Message {
	if (!isObject(value) || typeof value.text !== "string") return false;
	if (value.role === "user") return true;
	if (value.role === "tool") return typeof value.id === "string";
	return value.role === "assistant" && Array.isArray(value.calls) && value.calls.every(isCall);
}

/** Every call of a tool has its answer right after it, or the model's endpoint refuses the request. */
function answered(messages: Message[]): boolean {
	let waiting: string[] = [];
	for (const message of messages) {
		if (message.role === "tool") {
			if (!waiting.includes(message.id)) return false;
			waiting = waiting.filter((id) => id !== message.id);
			continue;
		}
		if (waiting.length > 0) return false;
		if (message.role === "assistant") waiting = message.calls.map((call) => call.id);
	}
	return waiting.length === 0;
}

async function conversation(request: Request): Promise<Message[]> {
	const { messages } = await readJson(request, MAX_BODY);
	if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_MESSAGES)
		throw invalid("Send the conversation as a list of messages");
	if (!messages.every(isMessage) || !answered(messages) || messages.at(-1)?.role === "assistant")
		throw invalid("The conversation is not one the assistant can answer");
	return messages;
}

/** The conversation within MAX_CHARACTERS, given up from its oldest tool answers on. */
export function within(messages: Message[], most = MAX_CHARACTERS): Message[] {
	let over = messages.reduce((sum, message) => sum + message.text.length, 0) - most;
	return messages.map((message) => {
		if (over <= 0 || message.role !== "tool" || message.text.length <= LEFT_OUT.length)
			return message;
		over -= message.text.length - LEFT_OUT.length;
		return { ...message, text: LEFT_OUT };
	});
}

/** What a person is told; the owner finds the endpoint's own words in the Worker's log. */
function unavailable(error: unknown): string {
	console.error("assistant:", error instanceof Error ? error.message : error);
	const busy = error instanceof ModelError && error.status === 429;
	return busy
		? "The assistant is busy. Try again in a minute"
		: "The assistant could not answer. Try again";
}

type Done = Extract<ModelEvent, { type: "done" }>;

interface Turn {
	events: AsyncGenerator<ModelEvent>;
	/** Ends the request to the model. */
	abort: () => void;
	/**
	 * Takes what the answer cost from the credits, and gives those left. `output` is what had arrived
	 * when the model did not say what it used.
	 */
	charge: (event: Done | undefined, output: string) => { left: Credits; kept: Promise<void> };
}

/**
 * The model's answer as lines of JSON. It is paid for whether or not the person waits for its end;
 * `paid` resolves once that is recorded.
 */
function streamed(turn: Turn): { body: ReadableStream<Uint8Array>; paid: Promise<void> } {
	const { promise: paid, resolve } = Promise.withResolvers<void>();
	const encoder = new TextEncoder();
	let output = "";
	let charged = false;
	const charge = (event?: Done): Credits | undefined => {
		if (charged) return undefined;
		charged = true;
		const { left, kept } = turn.charge(event, output);
		kept.then(resolve, (error: unknown) => {
			console.error("assistant: the credits were not recorded", error);
			resolve();
		});
		return left;
	};
	const body = new ReadableStream<Uint8Array>({
		async pull(controller) {
			const send = (event: AssistantEvent) =>
				controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
			try {
				const { done, value } = await turn.events.next();
				if (done) return controller.close();
				if (value.type === "text") output += value.text;
				if (value.type !== "done") return send(value);
				const credits = charge(value);
				send({
					type: "done",
					message: value.message,
					cut: value.cut,
					...(credits === undefined ? {} : { credits }),
				});
			} catch (error) {
				charge();
				send({ type: "error", message: unavailable(error) });
				controller.close();
			}
		},
		cancel() {
			turn.abort();
			charge();
		},
	});
	return { body, paid };
}

/** The next answer in a conversation with the assistant, streamed as AssistantEvent lines. */
export async function assistant(
	context: AccountsContext,
	request: Request,
	origin: EnvironmentConfig,
): Promise<Response> {
	const user = await signedIn(context, request);
	await limited(context, `assistant:${user.id}`);
	const settings = (await context.owner?.assistant.current()) ?? null;
	if (settings === null)
		throw new HttpError(503, "UNAVAILABLE", "The assistant is not switched on yet");
	const messages = within(await conversation(request));
	const release = await context.currentRelease(origin.name);
	const apps = (release?.tools ?? []).filter(runsInBrowser);
	const asked: Asked = { system: systemPrompt(apps), messages, tools: ASSISTANT_TOOLS };
	// A price is dollars for a million tokens, so a cost is in millionths of a dollar: each is a
	// thousandth of a credit.
	const most = costOf(mostUsed(settings, asked), settings.prices);
	const credits = await hold(context, user, "assistant", most);
	// Someone who leaves before the answer starts still has it settled.
	const { promise: settled, resolve } = Promise.withResolvers<void>();
	context.waitUntil?.(settled);
	const ending = new AbortController();
	const events = await askModel(settings, asked, ending.signal).catch(async (error: unknown) => {
		await credits.settle(0).finally(resolve);
		throw new HttpError(502, "UNAVAILABLE", unavailable(error));
	});
	const charge: Turn["charge"] = (event, output) => {
		const used = costOf(event?.used ?? estimateUsed(asked, output), settings.prices);
		return { left: credits.after(used), kept: credits.settle(used) };
	};
	const { body, paid } = streamed({ events, abort: () => ending.abort(), charge });
	paid.then(resolve);
	return new Response(body, {
		headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" },
	});
}

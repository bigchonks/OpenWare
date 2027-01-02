import { readFileSync } from "node:fs";
import { afterAll, expect, test, vi } from "vitest";
import { Conversation } from "../../apps/shell/src/services/assistant/conversation.ts";
import type { OpenDocument } from "../../apps/shell/src/services/assistant/documents.ts";
import { carryOut, lookedAt } from "../../apps/shell/src/services/assistant/tools.ts";
import { answerCall } from "../../packages/tool-sdk/src/agent/calls.ts";
import { type HeadlessSession, trackSession } from "../../packages/tool-sdk/src/headless/index.ts";
import type { AppCall } from "../../packages/tool-sdk/src/index.ts";
import { within } from "../../services/accounts/src/assistant.ts";
import { ASSISTANT_TOOLS, systemPrompt } from "../../services/accounts/src/assistant-prompt.ts";
import { type AssistantSettings, askModel } from "../../services/platform/src/assistant/index.ts";
import { models } from "./model.ts";

// Everything between the person's words and the document is what the site runs: the conversation,
// its tools, the instructions and the app's own session. Only the window around them is left out.

/** One thing a person asks for, and how the document tells that it was done. */
export interface Request<State> {
	/** What the person writes. */
	readonly says: string;
	/** Makes the document they have open. */
	readonly given?: (session: HeadlessSession<State>) => Promise<void>;
	/** Throws when the document, or the answer, is not what was asked for. */
	readonly done: (now: { state: State; answer: string; before: State }) => void;
}

interface App<State> {
	readonly id: string;
	readonly name: string;
	readonly start: () => HeadlessSession<State> | Promise<HeadlessSession<State>>;
	readonly requests: readonly Request<State>[];
}

interface Result {
	model: string;
	says: string;
	ok: boolean;
	answers: number;
	seconds: number;
	failures: string[];
	calls: string[];
	tokens: number;
}

/** Has the app's own page description read from the repository, and lets everything else through to the network. */
function serveCatalog(app: string): void {
	const catalog = readFileSync(
		new URL(`../../product/agents/${app}.json`, import.meta.url),
		"utf8",
	);
	const network = globalThis.fetch;
	vi.stubGlobal("document", { baseURI: "http://app.invalid/" });
	vi.stubGlobal("fetch", (input: string | URL | globalThis.Request, init?: RequestInit) =>
		String(input).startsWith("http://app.invalid/")
			? Promise.resolve(new Response(catalog))
			: network(input, init),
	);
}

async function answerOf(
	settings: AssistantSettings,
	asked: Parameters<typeof askModel>[1],
	signal: AbortSignal,
) {
	for await (const event of await askModel(settings, asked, signal))
		if (event.type === "done") return event;
	throw new Error("The model did not finish its answer");
}

/** The app's session as the page has it: the one that `trackSession` was given last. */
function documentIn({ id, name }: Pick<App<unknown>, "id" | "name">): OpenDocument {
	return {
		id: "open",
		app: { id, name },
		title: "Document1",
		ask: async () => async (call: AppCall) => {
			const answer = await answerCall({ type: "call", id: 1, call });
			if (answer.ok) return answer.result;
			throw new Error(answer.error);
		},
	};
}

/** The requests of this process: with ASSISTANT_PART=2/3, every third from the second on. */
function mine<Each>(requests: readonly Each[]): readonly Each[] {
	const [part = 1, parts = 1] = (process.env.ASSISTANT_PART ?? "1/1").split("/").map(Number);
	return requests.filter((_, index) => index % parts === part - 1);
}

/** What the requests took, one to a line with the calls that failed under it, and what they took on average. */
function report(title: string, results: readonly Result[]): string {
	const mean = (of: (result: Result) => number) =>
		(results.reduce((sum, each) => sum + of(each), 0) / Math.max(1, results.length)).toFixed(1);
	const lines = results.flatMap(({ ok, says, answers, seconds, failures, calls }) => [
		`${ok ? "done  " : "FAILED"} ${answers} answers ${seconds.toFixed(1)} s  ${says}`,
		...failures.map((failure) => `         ${failure}`),
		...(process.env.ASSISTANT_CALLS ? calls.map((call) => `         > ${call}`) : []),
	]);
	const done = results.filter(({ ok }) => ok).length;
	return [
		"",
		title,
		...lines,
		`${done} of ${results.length} done. On average ${mean(({ answers }) => answers)} answers, ${mean(({ seconds }) => seconds)} s, ${mean(({ tokens }) => tokens)} tokens and ${mean(({ failures }) => failures.length)} failed calls.`,
	].join("\n");
}

/** Runs every request of an app with every model, each in a new document, and prints what they took. */
export function tryRequests<State>(app: App<State>): void {
	serveCatalog(app.id);
	const results: Result[] = [];
	const system = systemPrompt([
		{ id: app.id, name: app.name, description: `${app.name} documents` } as never,
	]);

	async function ask(settings: AssistantSettings, request: Request<State>): Promise<void> {
		const session = trackSession(await app.start());
		await session.run("file.new", { unsaved: "discard" }).catch(() => undefined);
		await request.given?.(session);
		const before = structuredClone(session.state());
		const document = documentIn(app);
		(globalThis as unknown as { openedInTest: { document: unknown } }).openedInTest.document =
			document;
		const result: Result = {
			...{ model: settings.model, says: request.says, ok: false },
			...{ answers: 0, seconds: 0, failures: [], calls: [], tokens: 0 },
		};
		results.push(result);
		const conversation = new Conversation({
			async ask(messages, signal, onText) {
				const asked = { system, messages: within([...messages]), tools: ASSISTANT_TOOLS };
				const { message, cut, used } = await answerOf(settings, asked, signal);
				result.answers += 1;
				result.tokens += used.input + used.cached + used.output;
				if (message.text !== "") onText(message.text);
				return { message, cut };
			},
			carryOut: (call, work) => {
				result.calls.push(JSON.stringify([call.name, call.args]));
				// Nobody is there to ask, so the person allows everything.
				work.allowed = async () => true;
				return carryOut(call, work).catch((error: Error) => {
					result.failures.push(`${call.name}: ${error.message.split("\n")[0]}`);
					throw error;
				});
			},
			look: lookedAt,
			shown: () => document,
			storage: undefined,
		});
		const start = performance.now();
		conversation.send(request.says, []);
		await vi.waitFor(() => expect(conversation.working()).toBe(false), {
			timeout: 200_000,
			interval: 50,
		});
		result.seconds = (performance.now() - start) / 1000;
		const turn = conversation.turns[0];
		expect(turn?.problem ?? "", "the assistant answered").toBe("");
		const answer = turn?.parts.map((part) => ("text" in part ? part.text : "")).join("\n") ?? "";
		request.done({ state: session.state(), answer, before });
		result.ok = true;
	}

	const tried = models();
	test.skipIf(tried.length > 0)("needs a model in tests/assistant/.env.local", () => undefined);
	for (const settings of tried)
		for (const request of mine(app.requests))
			test(`${settings.model}: ${request.says}`, () => ask(settings, request));

	afterAll(() => {
		for (const { model } of tried)
			console.log(
				report(
					`${app.name} with ${model}`,
					results.filter((each) => each.model === model),
				),
			);
	});
}

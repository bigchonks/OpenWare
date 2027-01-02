type Json = Record<string, unknown>;
interface Sent {
	role: string;
	content?: string;
	tool_calls?: { function: { name: string } }[];
}

export const FIXTURE_MODEL = { model: "test-model", key: "test-model-key" };

type Reply = { text: string } | { calls: { name: string; args: Json }[] };

const call = (name: string, args: Json = {}): Reply => ({ calls: [{ name, args }] });

/** A step of a script: from what the last tool answered, the model's next reply. */
type Step = (answer: string) => Reply;

/** What the stand-in does for a message that holds a word, one reply after another. */
const SCRIPTS: [word: string, steps: Step[]][] = [
	["ready", [() => call("ready")]],
	[
		"snakes",
		[
			() => call("open_app", { app: "notes" }),
			() => call("commands"),
			() =>
				call("run", {
					steps: [{ command: "text.type", args: { text: "Snakes are legless reptiles." } }],
				}),
			() => call("state"),
			(answer) => ({
				text: answer.includes("legless") ? "I wrote a note about **snakes**." : "It went wrong.",
			}),
		],
	],
	[
		"clear",
		[
			() => call("run", { steps: [{ command: "text.delete" }] }),
			(answer) => ({
				text: answer.includes("declined") ? "I left the note as it is." : "Cleared.",
			}),
		],
	],
	["download", [() => call("save", { to: "computer" }), () => ({ text: "Your note is saved." })]],
];

function reply(messages: Sent[]): Reply {
	const from = messages.findLastIndex((message) => message.role === "user");
	// The document on screen and what its app can do come after the person's own words.
	const said = (messages[from]?.content ?? "").toLowerCase().split("\n\n")[0] ?? "";
	const script = SCRIPTS.find(([word]) => said.includes(word));
	const taken = messages.slice(from + 1).filter((message) => message.role === "assistant").length;
	const step = script?.[1][taken];
	if (step === undefined) return { text: `You said: ${said.split("\n")[0]}` };
	return step(messages.at(-1)?.content ?? "");
}

function chunks(answer: Reply): Json[] {
	const delta = (held: Json) => ({ choices: [{ delta: held, finish_reason: null }] });
	const parts =
		"text" in answer
			? answer.text.split(/(?<= )/).map((content) => delta({ content }))
			: answer.calls.map(({ name, args }, index) =>
					delta({
						tool_calls: [
							{
								index,
								id: `call-${crypto.randomUUID()}`,
								function: { name, arguments: JSON.stringify(args) },
							},
						],
					}),
				);
	return [
		delta({ reasoning_content: "Thinking." }),
		...parts,
		{ choices: [{ delta: {}, finish_reason: "text" in answer ? "stop" : "tool_calls" }] },
		{
			choices: [],
			usage: {
				prompt_tokens: 1000,
				completion_tokens: 100,
				prompt_tokens_details: { cached_tokens: 400 },
			},
		},
	];
}

/**
 * A stand-in for a model with a chat completions endpoint, for tests and throwaway stacks: it
 * follows a script for a message that holds one of a few words, and repeats any other.
 */
export async function modelFixture(request: Request): Promise<Response> {
	if (request.headers.get("Authorization") !== `Bearer ${FIXTURE_MODEL.key}`)
		return Response.json({ error: { message: "Wrong API key" } }, { status: 401 });
	const { messages } = (await request.json()) as { messages: Sent[] };
	const lines = chunks(reply(messages)).map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`);
	return new Response(`: keep-alive\n\n${lines.join("")}data: [DONE]\n\n`, {
		headers: { "Content-Type": "text/event-stream" },
	});
}

import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";

const HOSTILE = [
	null,
	"",
	" ",
	"\u0000",
	"x".repeat(100_000),
	Number.NaN,
	Infinity,
	-1,
	1e308,
	[],
	{},
];

const TOGGLES = [
	"text.bold",
	"text.italic",
	"text.underline",
	"text.strikethrough",
	"text.superscript",
	"text.subscript",
];

/** Calls that each must be a problem: every command with an argument it cannot take. */
const CALLS = [
	...HOSTILE.map((font) => ["text.font", { font }] as const),
	...["12", 0, 0.99, 1638.5, ...HOSTILE].map((size) => ["text.font-size", { size }] as const),
	...["#12345", "#GGGGGG", "Accent 9", "Accent 1, Lighter 100%", ...HOSTILE].map(
		(colour) => ["text.font-colour", { colour }] as const,
	),
	...TOGGLES.flatMap((id) => ["true", 1, ...HOSTILE].map((on) => [id, { on }] as const)),
];

test("An argument that a font command cannot take is a problem and changes nothing", async () => {
	const session = await createSession();
	await session.run("text.type", { text: "Plan" });
	await session.run("select.all");
	const { body, fontBoxes, pressed } = session.state();
	const accepted: string[] = [];
	for (const [id, args] of CALLS) {
		const run = session.run(id, args);
		const isTaken = await run.then(
			() => true,
			() => false,
		);
		if (isTaken) accepted.push(`${id} ${JSON.stringify(args).slice(0, 60)}`);
	}
	expect(accepted).toEqual([]);
	expect(session.state()).toMatchObject({ body, fontBoxes, pressed });
});

test("A size is rounded to the nearest half and stays within its limits step by step", async () => {
	const session = await createSession();
	await session.run("text.type", { text: "Plan" });
	await session.run("select.all");
	await session.run("text.font-size", { size: 10.3 });
	expect(session.state().fontBoxes.size).toBe(10.5);
	await session.run("text.font-size", { size: 1638 });
	await session.run("text.increase-size");
	await session.run("text.increase-point");
	expect(session.state().fontBoxes.size).toBe(1638);
	await session.run("text.font-size", { size: 1 });
	await session.run("text.decrease-size");
	await session.run("text.decrease-point");
	expect(session.state().fontBoxes.size).toBe(1);
});

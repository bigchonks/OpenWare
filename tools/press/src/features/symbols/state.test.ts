import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

const INSERT = "insert.symbol";
const INSERT_SPECIAL = "insert.special-character";

let session: Awaited<ReturnType<typeof createSession>>;

beforeEach(async () => {
	session = await createSession();
	await session.run("text.type", { text: "The fox" });
});

function runs(): { text: string; font: string }[] {
	return session
		.state()
		.body.flatMap((block) =>
			block.kind === "paragraph" ? block.runs.map(({ text, font }) => ({ text, font })) : [],
		);
}

test("Typing after a symbol in a font of its own goes on in the font of the text", async () => {
	const [{ font = "" } = {}] = runs();
	await session.run(INSERT, { character: "2192", font: "Noto Sans" });
	await session.run("text.type", { text: "on" });
	expect(runs()).toEqual([
		{ text: "The fox", font },
		{ text: "→", font: "Noto Sans" },
		{ text: "on", font },
	]);
	expect(session.state().undo[1]).toBe("Insert Symbol");
});

test("The symbols used last come first, each once and 20 at most", async () => {
	expect(session.state().recentSymbols).toEqual([..."€£¥©®™±≠≤≥÷×∞µαβπΩ∑☺"]);
	await session.run(INSERT, { character: "2192" });
	await session.run(INSERT, { character: "a3", from: "ASCII (hex)" });
	expect(session.state().recentSymbols).toEqual([..."£→€¥©®™±≠≤≥÷×∞µαβπΩ∑"]);
	await session.run(INSERT_SPECIAL, { name: "Section" });
	expect(session.state().recentSymbols[0]).toBe("£");
});

test("Repeats a symbol where the cursor is then", async () => {
	await session.run(INSERT, { character: "20AC" });
	await session.run("text.place", { paragraph: 1, offset: 0 });
	await session.run("edit.repeat");
	expect(runs().map(({ text }) => text)).toEqual(["€The fox€"]);
});

test("A symbol is a tracked insertion while changes are tracked", async () => {
	await session.run("tracking.track-changes", { on: true });
	await session.run("text.select", { paragraph: 1, start: 0, end: 3 });
	await session.run(INSERT_SPECIAL, { name: "Nonbreaking Hyphen" });
	expect(session.state().changes.map(({ kind, text }) => [kind, text])).toEqual([
		["Deleted", "The"],
		["Inserted", "\u2011"],
	]);
});

test("Does nothing with cells selected, and while Viewing", async () => {
	const expectNothing = async () => {
		expect(session.state().disabled).toEqual(expect.arrayContaining([INSERT, INSERT_SPECIAL]));
		await session.run(INSERT, { character: "20AC" });
		expect(JSON.stringify(session.state().body)).not.toContain("€");
	};
	await session.run("tracking.mode", { mode: "Viewing" });
	await expectNothing();
	await session.run("tracking.mode", { mode: "Editing" });
	expect(session.state().disabled).not.toContain(INSERT);
	await session.run("table.insert");
	await session.run("table.select", { what: "table" });
	await expectNothing();
});

test("Answers what is no character, kind of code, font or name with a problem", async () => {
	const wrong = [
		[INSERT, {}],
		[INSERT, { character: 1e9 }],
		[INSERT, { character: "110000" }],
		[INSERT, { character: "FFFC" }],
		[INSERT, { character: "41", from: "Octal" }],
		[INSERT, { character: "41", font: "" }],
		[INSERT_SPECIAL, {}],
		[INSERT_SPECIAL, { name: "Long Dash" }],
	] as const;
	const before = session.state();
	for (const [command, args] of wrong) {
		await expect(session.run(command, args)).rejects.toThrow();
		expect(session.state().body).toEqual(before.body);
		expect(session.state().recentSymbols).toEqual(before.recentSymbols);
	}
});

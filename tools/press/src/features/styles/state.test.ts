import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { builtInName } from "../../model/built-in-name.ts";
import { STYLES_ON_USE } from "../../model/style-catalog.ts";

const HOSTILE = [null, "", " ", "\u0000", "x".repeat(100_000), Number.NaN, 1e308, -1, [], {}];

async function sessionWith(text: string) {
	const session = await createSession();
	await session.run("text.type", { text });
	const first = () => {
		const [block] = session.state().body;
		if (block?.kind !== "paragraph") throw new Error("The first block is no paragraph");
		return block;
	};
	return { session, first };
}

test("An argument that a style command cannot take is a problem and changes nothing", async () => {
	const { session } = await sessionWith("Plan");
	const { body, undo } = session.state();
	const calls = [
		...HOSTILE.map((style) => ["style.apply", { style }] as const),
		...[0, 4, 1.5, "1", ...HOSTILE].map((level) => ["style.heading", { level }] as const),
	];
	for (const [id, args] of calls) await expect(session.run(id, args)).rejects.toThrow();
	expect(session.state()).toMatchObject({ body, undo });
});

test("A level that has no heading is a problem that tells the levels", async () => {
	const { session } = await sessionWith("Plan");
	await session.run("style.heading", { level: 4 }).catch(() => undefined);
	expect(session.state().problem).toBe("Level must be between 1 and 3.");
});

test("Every built-in style can be applied, is named in the catalog and taken back in one step", {
	timeout: 30_000,
}, async () => {
	const { session, first } = await sessionWith("Plan");
	await session.run("select.all");
	for (const { name, kind } of STYLES_ON_USE) {
		expect(builtInName(name), name).toBeDefined();
		await session.run("style.apply", { style: name });
		expect(kind === "character" ? first().runs[0]?.style : first().style).toBe(name);
		expect(session.state().styleBox).toBe(name);
		await session.run("edit.undo");
		expect(first()).toMatchObject({ style: "Normal", runs: [{ style: null }] });
	}
});

test("The levels of List Number have the indents and numbers of their styles", async () => {
	const { session, first } = await sessionWith("Plan");
	await session.run("style.apply", { style: "List Number 3" });
	expect(first().list).toEqual({ label: "1.", level: 1 });
	expect(first().indent).toEqual({ left: 46.3, right: 0, firstLine: -18 });
	await session.run("style.normal");
	expect(first()).toMatchObject({ list: null, indent: { left: 0, firstLine: 0 } });
});

test("A name is found whatever its capitals, and the box is empty for several styles", async () => {
	const { session } = await sessionWith("Plan\nText");
	await session.run("style.apply", { style: "intense QUOTE" });
	expect(session.state().styleBox).toBe("Intense Quote");
	await session.run("select.all");
	expect(session.state().styleBox).toBe("");
});

test("A character style at a cursor in no word is that of what is typed next", async () => {
	const { session, first } = await sessionWith("Plan ");
	await session.run("style.apply", { style: "Strong" });
	expect(session.state().styleBox).toBe("Strong");
	await session.run("text.type", { text: "B" });
	expect(first().runs).toMatchObject([
		{ text: "Plan ", bold: false },
		{ text: "B", bold: true, style: "Strong" },
	]);
	await session.run("style.apply", { style: "Default Paragraph Font" });
	expect(session.state().styleBox).toBe("Normal");
});

test("A linked style on all of a paragraph's text goes on the paragraph", async () => {
	const { session, first } = await sessionWith("Plan");
	await session.run("select.all");
	await session.run("style.apply", { style: "Title" });
	expect(first()).toMatchObject({ style: "Title", runs: [{ style: null, size: 28 }] });
});

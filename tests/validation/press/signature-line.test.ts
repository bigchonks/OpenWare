import { expect, test } from "vitest";
import {
	descendants,
	dialogSettings,
	expectFrame,
	expectSettings,
	makeLine,
	openFile,
	type Press,
	placeAtEnd,
	random,
	saveDocx,
	selectObjects,
	selectText,
} from "./support.ts";
import { Cast, type } from "./support-sources.ts";

const SIGNATURE = "insert.signature-line";
const INSTRUCTIONS =
	"Before signing this document, verify that the content you are signing is correct.";

/** A made-up line open with a signature line of these settings in a paragraph after it. */
async function signed(id: string, settings: (cast: Cast) => Record<string, unknown>) {
	const values = random(id);
	const line = makeLine(values);
	const cast = new Cast(values, line);
	const given = settings(cast);
	const tool = await openFile(line.file);
	await placeAtEnd(tool, 1);
	await type(tool, "\n");
	await tool.run(SIGNATURE, given);
	return { tool, cast, given };
}

const signer = (cast: Cast) => `${cast.next()} ${cast.next()}`;

const linesOf = (tool: Press) =>
	tool.state().objects.filter((object) => object.kind === "signature-line");

/** What Signature Setup shows with the document's only signature line selected. */
async function setup(tool: Press): Promise<Record<string, unknown>> {
	const lines = linesOf(tool);
	expect(lines).toHaveLength(1);
	await selectObjects(tool, ...lines.map((line) => line.name));
	return await dialogSettings(tool, SIGNATURE);
}

/** The attributes of the saved o:signatureline elements. */
async function savedLines(tool: Press) {
	const { document } = await saveDocx(tool);
	return descendants(document, "o:signatureline").map((line) => line.attributes);
}

test("press.signature-line.insert", async () => {
	const { tool, given } = await signed("press.signature-line.insert", (cast) => ({
		...{ signer: signer(cast), title: cast.next() },
	}));
	const [line, ...others] = linesOf(tool);
	expect(others).toEqual([]);
	expect(line).toMatchObject({
		...{ name: "Signature Line 1", wrapping: "in-line" },
		anchor: { in: null, paragraph: 2, offset: 0 },
	});
	if (line !== undefined) expectFrame(line, { width: 192, height: 96 });
	expect(await setup(tool)).toMatchObject(given);
	const [saved] = await savedLines(tool);
	expect(["t", "true"]).toContain(saved?.issignatureline);
	expect(saved?.["o:suggestedsigner"]).toBe(given.signer);
	expect(saved?.["o:suggestedsigner2"]).toBe(given.title);
});

test("press.signature-line.edit", async () => {
	const { tool, cast, given } = await signed("press.signature-line.edit", (made) => ({
		...{ signer: signer(made), title: made.next(), email: "signer@example.com" },
	}));
	const other = signer(cast);
	const shown = await setup(tool);
	const changes = { signer: other, showDate: false };
	await tool.run(SIGNATURE, { ...shown, ...changes });
	expect(await setup(tool)).toMatchObject({
		...{ ...given, ...changes, instructions: INSTRUCTIONS, allowComments: false },
	});
	const [saved, ...others] = await savedLines(tool);
	expect(others).toEqual([]);
	expect(saved?.["o:suggestedsigner"]).toBe(other);
	expect(["f", "false"]).toContain(saved?.showsigndate);
});

test("press.signature-line.round-trip", async () => {
	const { tool, given } = await signed("press.signature-line.round-trip", (cast) => ({
		...{ signer: signer(cast), instructions: `Sign in ${cast.next().toLowerCase()} ink` },
	}));
	const again = await openFile(await tool.save());
	expect(await setup(again)).toMatchObject({ ...given, allowComments: false, showDate: true });
});

test("press.signature-line.settings", async () => {
	const values = random("press.signature-line.settings");
	const line = makeLine(values);
	const tool = await openFile(line.file);
	await selectText(tool, 1, line.word(1, values.int(1, 7)).text);
	await expectSettings(tool, "press.signature-line");
	expect((await dialogSettings(tool, SIGNATURE)).instructions).toBe(INSTRUCTIONS);
});

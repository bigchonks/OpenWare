// @vitest-environment node
// jsdom has a TextEncoder of another realm, whose bytes are no Uint8Array of the tests.

import type { JsonValue } from "@openware/tool-sdk";
import { createFakePlatform } from "@openware/tool-sdk/testing";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

const MAIN = "word/document.xml";

type Session = Awaited<ReturnType<typeof createSession>>;
interface Kept {
	readonly [key: string]: JsonValue;
	readonly parts: { readonly [path: string]: JsonValue };
}

let platform: ReturnType<typeof createFakePlatform>;
let session: Session;

beforeEach(async () => {
	platform = createFakePlatform({
		capabilities: ["session.state", "session.live", "storage.scratch"],
	});
	session = await createSession(platform.openware);
	await session.run("text.type", { text: "One\nTwo\nThree" });
});

const kept = () => platform.sessionState as Kept;
const paragraph = (text: string) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`;
const texts = () =>
	session
		.state()
		.body.map((block) => (block.kind === "table" ? "table" : block.runs.map(({ text }) => text)))
		.map((text) => [text].flat().join(""));

/** Another person changes a part of the document, which the session has taken in once this resolves. */
async function othersEdit(change: (xml: string) => string, path = MAIN): Promise<void> {
	platform.othersChange((state) => {
		const { parts, ...rest } = state as Kept;
		return { ...rest, parts: { ...parts, [path]: change(String(parts[path])) } };
	});
	await new Promise((resolve) => setTimeout(resolve, 50));
}

test("The cursor stays in its cell as a row comes above it", async () => {
	await session.run("table.insert", { rows: 3, columns: 2 });
	const cell = { table: 1, row: 2, column: 2 };
	await session.run("text.place", { in: cell, paragraph: 1, offset: 0 });
	await session.run("text.type", { text: "Here" });
	await othersEdit((xml) => xml.replace(/<w:tr>.*?<\/w:tr>|<w:tr .*?<\/w:tr>/, "$&$&"));
	expect(session.state().selection.cursor).toMatchObject({ in: { ...cell, row: 3 }, offset: 4 });
	await session.run("table.select", { what: "row", table: 1, row: 3, column: 1 });
	await othersEdit((xml) => xml.replace("<w:body>", `<w:body>${paragraph("New")}`));
	expect(session.state().selection.cells).toMatchObject([
		{ table: 1, row: 3, column: 1 },
		{ table: 1, row: 3, column: 2 },
	]);
});

test("Another person's change is no step of one's own, and undo and redo keep it", async () => {
	const steps = session.state().undo.length;
	await othersEdit((xml) => xml.replace("Two", "Twofold"));
	expect(texts()).toEqual(["One", "Twofold", "Three"]);
	expect(session.state().undo).toHaveLength(steps);
	await session.run("text.type", { text: "!" });
	await othersEdit((xml) => xml.replace("<w:body>", `<w:body>${paragraph("New")}`));
	await session.run("edit.undo");
	expect(texts().slice(0, 3)).toEqual(["New", "One", "Twofold"]);
	await session.run("edit.redo");
	expect(texts()).toEqual(["New", "One", "Twofold", "Three!"]);
});

test("Taking in a change sends nothing back", async () => {
	await othersEdit((xml) => xml.replace("Two", "Twofold"));
	const saves = platform.sessionSaves.length;
	const shared = kept();
	await othersEdit((xml) => xml.replace("One", "Once"));
	expect(platform.sessionSaves).toHaveLength(saves);
	expect(kept().parts[MAIN]).toBe(String(shared.parts[MAIN]).replace("One", "Once"));
});

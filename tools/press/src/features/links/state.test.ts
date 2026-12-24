import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { currentDocument } from "../../model/document.ts";
import { readPart } from "../../model/package.ts";
import { childElements, type XmlElement } from "../../model/xml.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

let session: Session;

beforeEach(async () => {
	session = await createSession();
	await session.run("text.type", { text: "The quick brown fox\njumps over\nthe lazy dog" });
	await session.run("text.place", { paragraph: 1, offset: 0 });
});

async function selectQuick(): Promise<void> {
	await session.run("text.select", { paragraph: 1, start: 4, to: 1, end: 9 });
}

function links() {
	return session.state().links.map(({ paragraph, start, end, address, place }) => ({
		...{ paragraph, start, end },
		to: address ?? `#${place}`,
	}));
}

function text(paragraph: number): string {
	const block = session.state().body[paragraph - 1];
	return block?.kind === "paragraph" ? block.runs.map((run) => run.text).join("") : "";
}

function elementsNamed(parent: XmlElement, name: string): XmlElement[] {
	return childElements(parent).flatMap((each) => [
		...(each.name === name ? [each] : []),
		...elementsNamed(each, name),
	]);
}

function saved(name: string): XmlElement[] {
	const { pack, main } = currentDocument();
	return elementsNamed(readPart(pack, main), name);
}

test("links each paragraph of a selection of several, and removes all its links at once", async () => {
	await session.run("text.select", { paragraph: 1, start: 16, to: 3, end: 3 });
	await session.run("insert.link", { address: "https://example.com", text: "ignored" });
	expect(links()).toEqual([
		{ paragraph: 1, start: 16, end: 19, to: "https://example.com" },
		{ paragraph: 2, start: 0, end: 10, to: "https://example.com" },
		{ paragraph: 3, start: 0, end: 3, to: "https://example.com" },
	]);
	await session.run("edit.remove-link");
	expect(links()).toEqual([]);
	expect(session.state().body.flatMap((block) => ("runs" in block ? block.runs : []))).toHaveLength(
		3,
	);
});

test("links a part of a link anew and leaves the rest of it", async () => {
	await selectQuick();
	await session.run("insert.link", { address: "https://example.com" });
	await session.run("text.select", { paragraph: 1, start: 6, to: 1, end: 12 });
	await session.run("insert.link", { address: "https://example.org" });
	expect(links()).toEqual([
		{ paragraph: 1, start: 4, end: 6, to: "https://example.com" },
		{ paragraph: 1, start: 6, end: 12, to: "https://example.org" },
	]);
	expect(text(1)).toBe("The quick brown fox");
});

test("replaces the selected text, and a link's whole text with the cursor in it", async () => {
	await selectQuick();
	await session.run("insert.link", { address: "example.com:8080/a", text: "slow\nred" });
	expect(text(1)).toBe("The slow red brown fox");
	expect(links()).toEqual([{ paragraph: 1, start: 4, end: 12, to: "http://example.com:8080/a" }]);
	await session.run("text.place", { paragraph: 1, offset: 4 });
	await session.run("insert.link", { place: "Top of the Document", text: "up" });
	expect(text(1)).toBe("The up brown fox");
	expect(links()).toEqual([{ paragraph: 1, start: 4, end: 6, to: "#_top" }]);
	await session.run("edit.undo");
	expect(text(1)).toBe("The slow red brown fox");
});

test("types what it leads to where nothing is selected, and goes on typing outside the link", async () => {
	await session.run("text.place", { paragraph: 3, offset: 12 });
	await session.run("insert.link", { email: "ana@example.com" });
	await session.run("text.type", { text: "!" });
	expect(text(3)).toBe("the lazy dogana@example.com!");
	expect(links()).toEqual([{ paragraph: 3, start: 12, end: 27, to: "mailto:ana@example.com" }]);
});

test("follows a link to the top of the document and gives an address back", async () => {
	await session.run("text.select", { paragraph: 3, start: 0, to: 3, end: 3 });
	await session.run("insert.link", { place: "Top of the Document" });
	expect(await session.run("edit.open-link")).toEqual({ paragraph: 1, page: 1 });
	expect(session.state().selection.cursor).toEqual({ in: null, paragraph: 1, offset: 0 });
	await selectQuick();
	await session.run("insert.link", { address: "HTTPS://example.com" });
	expect(await session.run("edit.open-link")).toEqual({ address: "HTTPS://example.com" });
});

test.each([
	[{ address: "file:///etc/passwd" }, "Press opens only web pages and e-mail addresses."],
	[{ address: " java\nscript:alert(1)" }, "Press opens only web pages and e-mail addresses."],
	[{ address: " " }, "Enter an address."],
	[{ email: "" }, "Enter an address."],
	[{ heading: "Nowhere" }, "There is no heading Nowhere."],
	[{ heading: 1e9 }, "There is no heading 1000000000."],
	[{ heading: {} }, "heading must be text."],
	[{ address: null }, "address must be text."],
])("changes nothing for %o", async (args, problem) => {
	await selectQuick();
	const before = currentDocument().pack;
	await expect(session.run("insert.link", args)).rejects.toThrow(problem);
	expect(currentDocument().pack).toBe(before);
});

test("marks what Copy Link to Location copies a link to", async () => {
	await session.run("text.select", { paragraph: 1, start: 4, to: 2, end: 5 });
	const copied = await session.run("edit.copy-link-to-location");
	expect(copied).toMatch(/^#_Link\d{9}$/);
	const [start] = saved("w:bookmarkStart");
	const [end] = saved("w:bookmarkEnd");
	expect(`#${start?.attributes["w:name"]}`).toBe(copied);
	expect(end?.attributes["w:id"]).toBe(start?.attributes["w:id"]);
	await session.run("text.place", { paragraph: 3, offset: 0 });
	await session.run("insert.link", { place: String(copied).slice(1), text: "there " });
	expect(await session.run("edit.copy-link")).toBeUndefined();
	await session.run("text.place", { paragraph: 3, offset: 1 });
	expect(await session.run("edit.copy-link")).toBe(copied);
	expect(await session.run("edit.open-link")).toEqual({ paragraph: 1, page: 1 });
	expect(session.state().selection.cursor).toEqual({ in: null, paragraph: 1, offset: 4 });
});

test("marks the cursor's paragraph, an empty one too", async () => {
	await session.run("text.place", { paragraph: 3, offset: 12 });
	await session.run("text.type", { text: "\n" });
	await session.run("edit.copy-link-to-location");
	const marks = childElements(saved("w:p").at(-1)).map((each) => each.name);
	expect(marks.slice(-2)).toEqual(["w:bookmarkStart", "w:bookmarkEnd"]);
});

test("tells of a place that is gone", async () => {
	await session.run("text.select", { paragraph: 2, start: 0, to: 2, end: 5 });
	const copied = String(await session.run("edit.copy-link-to-location")).slice(1);
	await selectQuick();
	await session.run("insert.link", { place: copied });
	await session.run("edit.undo-to", { step: 2 });
	await expect(session.run("insert.link", { place: copied })).rejects.toThrow(
		`There is no bookmark named ${copied}.`,
	);
});

test("links with cells selected are disabled, and links in cells are listed", async () => {
	await session.run("text.place", { paragraph: 3, offset: 12 });
	await session.run("table.insert", { columns: 2, rows: 1 });
	await session.run("insert.link", { address: "https://example.com" });
	expect(session.state().links[0]?.in).toEqual({ table: 1, row: 1, column: 1 });
	await session.run("table.select", { what: "table" });
	const { disabled } = session.state();
	expect(disabled).toContain("insert.link");
	expect(disabled).not.toContain("edit.remove-link");
	await session.run("edit.remove-link");
	expect(session.state().links).toEqual([]);
});

test("the commands of a link are disabled where there is none", () => {
	const { disabled } = session.state();
	expect(disabled).toEqual(
		expect.arrayContaining(["edit.open-link", "edit.copy-link", "edit.remove-link"]),
	);
	expect(disabled).not.toContain("insert.link");
});

test("the dialog opens with the link's own values", async () => {
	await selectQuick();
	expect(await session.run("dialog.settings", { command: "insert.link" })).toMatchObject({
		text: "quick",
	});
	await session.run("insert.link", {
		email: "ana@example.com",
		subject: "Hello there",
		screenTip: "Write",
	});
	expect(await session.run("dialog.settings", { command: "insert.link" })).toMatchObject({
		email: "ana@example.com",
		subject: "Hello there",
		screenTip: "Write",
		text: "quick",
	});
});

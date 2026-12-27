import { strFromU8, unzipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { currentLayout } from "../../model/state.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

const PRIMARY = { header: "primary", section: 1 };

let session: Session;

beforeEach(async () => {
	session = await createSession();
});

const headers = () => session.state().pages.map((page) => page.header);
const cursor = () => session.state().selection.cursor;
const type = (text: string) => session.run("text.type", { text });

async function savedParts(options = {}): Promise<Record<string, string>> {
	const { bytes } = await session.save(options);
	const parts = Object.entries(unzipSync(bytes));
	return Object.fromEntries(parts.map(([path, part]) => [path, strFromU8(part)]));
}

const headerPaths = (parts: Record<string, string>) =>
	Object.keys(parts).filter((path) => /^word\/header\d+\.xml$/.test(path));

/** A document of two sections, a page each, that show the header Shared, with the cursor in that of page 2. */
async function openTwoSections(): Promise<void> {
	await type("One");
	await session.run("layout.section-break", { kind: "next-page" });
	await type("Two");
	await session.run("header.edit", { page: 1 });
	await type("Shared");
	await session.run("header.edit", { page: 2 });
}

test("A wrong argument is a problem and changes nothing", async () => {
	await openTwoSections();
	const before = session.state();
	const wrong: [string, Record<string, unknown>][] = [
		["header.different-first-page", { on: "yes" }],
		["header.different-odd-even", { on: 1 }],
		["header.link-to-previous", { on: "no" }],
		["header.link-to-previous", { confirm: 3 }],
		["header.show-document-text", { on: null }],
		["header.position", { header: 1584.5 }],
		["header.position", { footer: -1 }],
		["header.position", { header: Number.NaN }],
		["header.position", { header: "10" }],
		["header.alignment-tab", { alignment: "Middle" }],
		["header.alignment-tab", { leader: 2 }],
		["header.document-info", {}],
		["header.document-info", { item: "toString" }],
	];
	for (const [command, args] of wrong) {
		await expect(session.run(command, args), command).rejects.toThrow();
		expect({ ...session.state(), problem: null }).toEqual(before);
	}
});

test("The header being edited gives way to the one its page shows, and comes back with its text", async () => {
	await session.run("header.edit");
	await type("Report");
	await session.run("header.different-first-page");
	expect(cursor()).toEqual({ in: { header: "first", section: 1 }, paragraph: 1, offset: 0 });
	await type("Cover");
	await session.run("header.different-first-page");
	expect(headers()).toEqual(["Report"]);
	expect(cursor()?.in).toEqual(PRIMARY);
	await session.run("header.different-first-page");
	expect(headers()).toEqual(["Cover"]);
	await session.run("edit.undo", { count: 3 });
	expect(headers()).toEqual(["Report"]);
	expect(cursor()?.in).toEqual(PRIMARY);
});

test("Turning on what is on already is no step of Undo", async () => {
	await session.run("header.different-odd-even", { on: true });
	await session.run("header.different-odd-even", { on: true });
	await session.run("header.different-first-page", { on: false });
	expect(session.state().undo).toEqual(["Different Odd & Even Pages"]);
});

test("A copy of a header keeps its picture and gives its objects names of their own", async () => {
	await openTwoSections();
	await session.run("insert.text-box", { design: "Simple Text Box" });
	const names = () => session.state().objects.map(({ name }) => name);
	const before = names();
	expect(before.length).toBeGreaterThan(0);
	await session.run("header.edit", { page: 2 });
	await session.run("header.link-to-previous");
	const after = names();
	expect(after).toHaveLength(2 * before.length);
	expect(new Set(after).size).toBe(after.length);
	expect(session.state().disabled).not.toContain("header.link-to-previous");
});

test("Linking deletes the header from the file, and Undo brings it back", async () => {
	await openTwoSections();
	await session.run("header.link-to-previous", { on: false });
	await type("Own ");
	expect(headers()).toEqual(["Shared", "Own Shared"]);
	expect(headerPaths(await savedParts())).toHaveLength(2);
	await expect(session.run("header.link-to-previous")).rejects.toThrow("delete this header");
	expect(session.state().problem).toBeNull();
	await session.run("header.link-to-previous", { confirm: true });
	expect(headers()).toEqual(["Shared", "Shared"]);
	const parts = await savedParts();
	expect(headerPaths(parts)).toHaveLength(1);
	expect(Object.values(parts).join("")).not.toContain("Own ");
	await session.run("edit.undo");
	expect(headers()).toEqual(["Shared", "Own Shared"]);
});

test("Linking an empty header asks nothing, and a footer's question names it", async () => {
	await openTwoSections();
	await session.run("header.link-to-previous", { on: false });
	await session.run("select.all");
	await session.run("text.delete");
	await session.run("header.link-to-previous", { on: true });
	expect(headers()).toEqual(["Shared", "Shared"]);
	await session.run("header.edit-footer", { page: 2 });
	await session.run("header.link-to-previous", { on: false });
	await type("Foot");
	await expect(session.run("header.link-to-previous")).rejects.toThrow(
		"Do you want to delete this footer and use the previous section's?",
	);
});

test("The body shows again once the header is closed, and as the next one is edited", async () => {
	expect(session.state().disabled).toContain("header.show-document-text");
	await session.run("header.edit");
	await session.run("header.show-document-text");
	expect(session.state().documentTextShown).toBe(false);
	await session.run("header.close");
	expect(session.state().documentTextShown).toBe(true);
	await session.run("header.edit");
	expect(session.state().documentTextShown).toBe(true);
	expect(session.state().undo).toEqual([]);
});

test("The header's place moves the text only where there is a header", async () => {
	await type("Body");
	const top = () => currentLayout().pages[0]?.body.lines[0]?.top ?? 0;
	const before = top();
	await session.run("header.position", { header: 200 });
	expect(top()).toBe(before);
	await session.run("header.edit");
	await type("Tall");
	expect(top()).toBeGreaterThan(200);
	const { header, footer } = (await session.run("dialog.settings", {
		command: "header.position",
	})) as { header: number; footer: number };
	expect([header, footer]).toEqual([200, 35.4]);
});

test("A file name in a header follows the document's, in the file saved too", async () => {
	await session.run("header.edit");
	await session.run("header.document-info", { item: "file-name" });
	expect(headers()).toEqual([session.state().document.name]);
	const parts = await savedParts({ name: "plan", format: "docx" });
	expect(
		headerPaths(parts)
			.map((path) => parts[path])
			.join(""),
	).toContain(">plan.docx<");
	expect(headers()).toEqual(["plan.docx"]);
	expect(session.state().document.unsaved).toBe(false);
	await session.save({ name: "report", format: "docx" });
	expect(headers()).toEqual(["report.docx"]);
});

test("An alignment tab has its leader and takes the place of the selected text", async () => {
	await session.run("header.edit");
	await type("Gone");
	await session.run("select.all");
	const tab = { alignment: "Centre", relativeTo: "Indent", leader: "Dashes" };
	await session.run("header.alignment-tab", tab);
	expect(headers()).toEqual(["\t"]);
	const parts = await savedParts();
	const header = headerPaths(parts)
		.map((path) => parts[path])
		.join("");
	expect(header).toContain('w:relativeTo="indent" w:alignment="center" w:leader="hyphen"');
});

test("Viewing changes no headers", async () => {
	await session.run("header.edit");
	await session.run("tracking.mode", { mode: "Viewing" });
	const { disabled } = session.state();
	for (const name of ["different-first-page", "different-odd-even", "position", "alignment-tab"]) {
		expect(disabled).toContain(`header.${name}`);
	}
	expect(disabled).not.toContain("header.show-document-text");
});

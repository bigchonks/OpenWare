import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

const THEME = "design.theme";
const PART = "word/theme/theme1.xml";

let session: Awaited<ReturnType<typeof createSession>>;

beforeEach(async () => {
	session = await createSession();
});

const theme = () => session.state().document.theme;
const savedParts = async () => unzipSync((await session.save()).bytes);
const savedText = async (path: string) => strFromU8((await savedParts())[path] ?? new Uint8Array());

/** Opens the document that is there with its parts changed. */
async function reopen(change: (parts: Record<string, Uint8Array>) => void): Promise<void> {
	const parts = await savedParts();
	change(parts);
	await session.open([{ name: "changed.docx", bytes: zipSync(parts) }]);
}

function replaceIn(parts: Record<string, Uint8Array>, path: string, from: string, to: string) {
	const text = strFromU8(parts[path] ?? new Uint8Array());
	expect(text).toContain(from);
	parts[path] = strToU8(text.replace(from, to));
}

test("A theme brings its colours, its fonts and its effects", async () => {
	await session.run(THEME, { theme: "Glow" }).catch(() => undefined);
	expect(theme().name).toBe("Openware");
	await session.run(THEME, { theme: "Bloom" });
	expect(theme()).toMatchObject({
		name: "Bloom",
		colours: { dark1: "#3B0A2A", light2: "#FCE7F3", followedHyperlink: "#6B21A8" },
		fonts: { heading: "Merriweather", body: "Open Sans" },
	});
	const saved = await savedText(PART);
	expect(saved).toContain('<a:fmtScheme name="Glow">');
	expect(saved).toContain("<a:glow ");
});

test("A document without a theme gets one", async () => {
	await reopen((parts) => {
		delete parts[PART];
		const path = "word/_rels/document.xml.rels";
		const relationships = strFromU8(parts[path] ?? new Uint8Array());
		parts[path] = strToU8(relationships.replace(/<Relationship [^>]*\/theme"[^>]*\/>/, ""));
	});
	expect(theme().name).toBe("");
	await session.run(THEME, { theme: "Atlas" });
	await reopen(() => undefined);
	expect(theme()).toMatchObject({ name: "Atlas", colours: { accent1: "#2C7BB6" } });
});

test("The defaults for new objects stay in the file, and what names the old theme goes", async () => {
	const defaults = "<a:objectDefaults><a:spDef/></a:objectDefaults>";
	await reopen((parts) => {
		replaceIn(parts, PART, "<a:objectDefaults/>", defaults);
		replaceIn(parts, PART, "</a:theme>", "<a:extLst><a:ext uri='family'/></a:extLst></a:theme>");
	});
	await session.run(THEME, { theme: "Paper" });
	const saved = await savedText(PART);
	expect(saved).toContain(defaults);
	expect(saved).not.toContain("family");
});

test("The theme that the document has already is no change", async () => {
	await session.run(THEME, { theme: "Openware" });
	expect(session.state().undo).toEqual([]);
	await session.run(THEME, { theme: "Prism" });
	await session.run(THEME, { theme: "Prism" });
	expect(session.state().undo).toEqual(["Themes"]);
});

test("A theme with a built-in name and other colours gives way to the built-in one", async () => {
	await reopen((parts) => replaceIn(parts, PART, "EA580C", "123456"));
	expect(theme()).toMatchObject({ name: "Openware", colours: { accent2: "#123456" } });
	await session.run(THEME, { theme: "Openware" });
	expect(theme().colours.accent2).toBe("#EA580C");
});

test("Bad names are problems, and Viewing changes no theme", async () => {
	for (const name of [undefined, null, 7, {}, "", "toString", "harbor"]) {
		await expect(session.run(THEME, { theme: name })).rejects.toThrow();
	}
	expect(session.state().problem).toBe("There is no theme named harbor.");
	await session.run("tracking.mode", { mode: "Viewing" });
	expect(session.state().disabled).toContain(THEME);
	await session.run(THEME, { theme: "Harbor" });
	expect(theme().name).toBe("Openware");
});

test("The page colour stays, and one of the theme follows it", async () => {
	expect(session.state().document.pageFill).toBeNull();
	const colour = '<w:background w:color="2563EB" w:themeColor="accent1"/>';
	await reopen((parts) => replaceIn(parts, "word/document.xml", "<w:body>", `${colour}<w:body>`));
	expect(session.state().document.pageFill).toBeNull();
	await reopen((parts) =>
		replaceIn(
			parts,
			"word/settings.xml",
			"<w:defaultTabStop",
			"<w:displayBackgroundShape/><w:defaultTabStop",
		),
	);
	const fill = (hex: string) => ({ kind: "solid", colour: { hex, theme: "Accent 1" } });
	expect(session.state().document.pageFill).toEqual(fill("#2563EB"));
	await session.run(THEME, { theme: "Harbor" });
	expect(session.state().document.pageFill).toEqual(fill("#1D4E89"));
});

import { describe, expect, it } from "vitest";
import type { ShellTool } from "./releases.ts";
import {
	fold,
	inWords,
	isTagged,
	near,
	searchApps,
	similarityNote,
	tagsIn,
	tagsOf,
} from "./search.ts";
import shared from "./search-cases.json" with { type: "json" };

const tool = (id: string, name: string, description = "", project = id): ShellTool => ({
	id,
	name,
	description,
	project,
	capabilities: [],
	telemetryEvents: [],
	build: "0".repeat(32),
	commit: "0".repeat(40),
	frameSrc: "",
	browser: true,
	downloads: [],
	version: null,
	changes: [],
	opens: [],
});

const TOOLS = [
	tool("audio-editor", "Audio editor"),
	tool("example", "Example", "Template tool that exercises every bridge capability."),
	tool("pdf-toolkit", "PDF toolkit", "Arrange, merge and split pages."),
	tool("recorder", "Voice notes", "Makes recordings with your microphone.", "voice-notes"),
];

const found = (query: string) => searchApps(TOOLS, query).matches.map((match) => match.tool.id);
const similar = (query: string) =>
	searchApps(TOOLS, query)
		.matches.filter((match) => match.similar)
		.map((match) => match.tool.id);

describe("fold", () => {
	it("drops case, accents and punctuation", () => {
		expect(fold("  Café-Éditeur 2.0! ")).toBe("cafe editeur 2 0");
	});
});

describe("near", () => {
	it("counts a missing, extra, wrong or swapped letter as one edit", () => {
		expect(near("audacty", "audacity", 1)).toBe(true);
		expect(near("audacityy", "audacity", 1)).toBe(true);
		expect(near("audicity", "audacity", 1)).toBe(true);
		expect(near("auadcity", "audacity", 1)).toBe(true);
		expect(near("adcity", "audacity", 1)).toBe(false);
		expect(near("pdf", "pdg", 0)).toBe(false);
	});
});

describe("searchApps", () => {
	it("lists every app for an empty search", () => {
		expect(found("  ")).toEqual(TOOLS.map((each) => each.id));
		expect(similar("")).toEqual([]);
	});

	it("needs every word in the name, description or project", () => {
		expect(found("pdf  MERGE")).toEqual(["pdf-toolkit"]);
		expect(found("pdf waveform")).toEqual([]);
		expect(found("no such app anywhere")).toEqual([]);
	});

	it("puts a match in the name before one in the description", () => {
		const tools = [tool("a", "Viewer", "Shows a toolkit"), tool("b", "Toolkit")];
		expect(searchApps(tools, "toolkit").matches.map((match) => match.tool.id)).toEqual(["b", "a"]);
	});

	it("finds the apps for what a well-known program does", () => {
		expect(found("audacity")).toEqual(["audio-editor", "recorder"]);
		expect(similar("audacity")).toEqual(["audio-editor", "recorder"]);
		expect(searchApps(TOOLS, "audacity").software).toEqual(["Audacity"]);
		expect(found("Adobe Acrobat")).toEqual(["pdf-toolkit"]);
		expect(found("garage band")).toEqual(["audio-editor", "recorder"]);
		expect(found("photoshop")).toEqual([]);
		expect(searchApps(TOOLS, "photoshop").software).toEqual(["Adobe Photoshop"]);
	});

	it("reads a program's name while it is typed and with a typing mistake", () => {
		expect(found("audac")).toEqual(["audio-editor", "recorder"]);
		expect(searchApps(TOOLS, "audac").software).toEqual([]);
		expect(found("audacty")).toEqual(["audio-editor", "recorder"]);
		expect(searchApps(TOOLS, "audacty").software).toEqual(["Audacity"]);
		expect(found("au")).toEqual(["audio-editor"]);
	});

	it("ignores the words around a program's name", () => {
		expect(found("free alternative to audacity")).toEqual(["audio-editor", "recorder"]);
		expect(found("apps like acrobat")).toEqual(["pdf-toolkit"]);
	});

	it("finds an app by a topic word it does not use itself", () => {
		expect(found("sound")).toEqual(["audio-editor", "recorder"]);
		expect(found("watermark")).toEqual(["pdf-toolkit"]);
		expect(similar("watermark")).toEqual(["pdf-toolkit"]);
	});

	it("lists an app's own match before a similar app", () => {
		expect(found("voice")).toEqual(["recorder", "audio-editor"]);
		expect(similar("voice")).toEqual(["audio-editor"]);
	});

	it("forgives a typing mistake in an app's own words", () => {
		expect(found("tolkit")).toEqual(["pdf-toolkit"]);
		expect(found("exmaple")).toEqual(["example"]);
		expect(similar("tolkit")).toEqual([]);
	});

	it("names a brand's every program", () => {
		expect(found("adobe")).toEqual(["audio-editor", "pdf-toolkit", "recorder"]);
	});
});

// The Openware app (apps/desktop) runs the same cases against its own search.
describe("the cases shared with the Openware app", () => {
	const apps = shared.apps.map((app) => tool(app.id, app.name, app.description, app.project));
	it.each(shared.cases)("$query", (expected) => {
		const search = searchApps(apps, expected.query);
		expect(search.matches.map((match) => match.tool.id)).toEqual(expected.found);
		expect(search.matches.filter((match) => match.similar).map((match) => match.tool.id)).toEqual(
			expected.similar ?? [],
		);
		expect(search.software).toEqual(expected.software ?? []);
	});
});

describe("tags", () => {
	const labels = (name: string, description: string) =>
		tagsOf({ name, description }).map((tag) => tag.label);

	it("come from the words of an app's name and description", () => {
		expect(labels("Press", "Write and lay out documents. Opens Word files.")).toEqual([
			"Documents",
		]);
		expect(labels("Slides", "")).toEqual(["Presentations"]);
		expect(labels("Frames", "Turns a video into images.")).toEqual(["Images", "Video"]);
		expect(labels("Example", "A test app.")).toEqual([]);
	});

	it("are listed once by label, and filter the apps", () => {
		expect(tagsIn(TOOLS).map((tag) => tag.id)).toEqual(["audio", "notes", "pdf"]);
		const tagged = (id?: string) => TOOLS.filter((app) => isTagged(app, id)).map((app) => app.id);
		expect(tagged("audio")).toEqual(["audio-editor", "recorder"]);
		expect(tagged()).toHaveLength(TOOLS.length);
	});
});

describe("similarityNote", () => {
	it("names the programs the search named, else the search", () => {
		expect(similarityNote(searchApps(TOOLS, "audacity"), "audacity")).toBe("Similar to Audacity");
		expect(similarityNote(searchApps(TOOLS, "audacity reaper"), "audacity reaper")).toBe(
			"Similar to Audacity and Reaper",
		);
		expect(similarityNote(searchApps(TOOLS, "sound"), " sound ")).toBe("Related to “sound”");
	});
});

describe("inWords", () => {
	it("joins names as a sentence does", () => {
		expect(inWords([])).toBe("");
		expect(inWords(["A"])).toBe("A");
		expect(inWords(["A", "B", "C"])).toBe("A, B and C");
	});
});

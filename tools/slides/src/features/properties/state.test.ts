// @vitest-environment node
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { takeAccountName } from "../../model/account-name.ts";
import { statisticsTexts } from "./state.ts";

let tool: ReturnType<typeof createSession>;

beforeEach(async () => {
	takeAccountName(undefined);
	tool = createSession();
	await tool.run("file.new");
});

const settings = () => tool.run("dialog.settings", { command: "file.properties" });

async function savedPart(path: string): Promise<string> {
	const { bytes } = await tool.save();
	const part = unzipSync(bytes)[path];
	return part === undefined ? "" : strFromU8(part);
}

/** Opens the presentation's file with parts of it changed. */
async function reopenWith(change: (parts: Record<string, string>) => void): Promise<void> {
	const { name, bytes } = await tool.save();
	const files = unzipSync(bytes);
	const parts = Object.fromEntries(
		Object.entries(files).map(([path, data]) => [path, strFromU8(data)]),
	);
	change(parts);
	const packed = Object.entries(parts).map(([path, text]) => [path, strToU8(text)]);
	await tool.open([{ name, bytes: zipSync(Object.fromEntries(packed)) }]);
}

describe("file.properties", () => {
	it("sets what is given in one step to undo, and leaves the rest", async () => {
		await tool.run("file.properties", { title: "Review", comments: "One\nTwo & three" });
		await tool.run("file.properties", { title: "Plan", tags: "q4; finance" });
		expect(await settings()).toEqual({
			title: "Plan",
			subject: "",
			author: "",
			tags: "q4; finance",
			categories: "",
			comments: "One\nTwo & three",
		});
		expect(tool.state().history.undo).toEqual(["Properties", "Properties"]);
		await tool.run("edit.undo");
		expect(await settings()).toMatchObject({ title: "Review", tags: "" });
		await tool.run("edit.redo");
		await tool.open([await tool.save()]);
		expect(await settings()).toMatchObject({ title: "Plan", tags: "q4; finance" });
	});

	it("makes no step when nothing changes, and refuses what is no text", async () => {
		await tool.run("file.properties", { title: "", author: "" });
		expect(tool.state().history.undo).toEqual([]);
		await expect(tool.run("file.properties", { title: 7 })).rejects.toThrow();
		expect(tool.state().problem).toBeTruthy();
		expect(await settings()).toMatchObject({ title: "" });
	});

	it("keeps what else the file says of itself, whatever prefixes it uses", async () => {
		await tool.run("file.properties", { title: "Review", tags: "q4" });
		await reopenWith((parts) => {
			parts["docProps/core.xml"] =
				'<coreProperties xmlns="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:d="http://purl.org/dc/elements/1.1/"><d:title>Old</d:title><keywords>a</keywords><revision>4</revision></coreProperties>';
		});
		expect(await settings()).toMatchObject({ title: "Old", tags: "a" });
		await tool.run("file.properties", { title: "New", tags: "b", subject: "Q4" });
		const saved = await savedPart("docProps/core.xml");
		expect(saved).toContain("<d:title>New</d:title><keywords>b</keywords><revision>4</revision>");
		expect(saved).toContain("<d:subject>Q4</d:subject>");
	});

	it("opens and saves a file whose properties are damaged", async () => {
		await tool.run("file.properties", { title: "Review" });
		await reopenWith((parts) => {
			parts["docProps/core.xml"] = "<cp:coreProperties>";
			parts["docProps/app.xml"] = "nothing";
		});
		expect(await settings()).toMatchObject({ title: "" });
		await tool.run("file.properties", { title: "Plan" });
		expect(await savedPart("docProps/core.xml")).toContain("<dc:title>Plan</dc:title>");
		expect(await savedPart("docProps/app.xml")).toContain("<Slides>1</Slides>");
	});

	it("gives new presentations the signed-in person as their author", async () => {
		takeAccountName(" Sam\u0007 Reed ");
		await tool.run("file.new");
		expect(await settings()).toMatchObject({ title: "", author: "Sam Reed" });
		expect(tool.state().history.undo).toEqual([]);
	});
});

describe("the statistics", () => {
	it("count slides, notes and text, and tell the size of the file", async () => {
		await tool.run("slide.new", { layout: "Title and Content" });
		await tool.run("slide.notes", { text: "Speak up" });
		await tool.run("slide.hide", { on: true });
		await tool.run("text.edit", { object: "Title 1" });
		await tool.run("text.type", { text: "One two three" });
		expect(tool.state().presentation.statistics).toEqual({ slides: 2, hiddenSlides: 1, notes: 1 });
		expect(statisticsTexts()).toEqual([
			"2 slides, 1 hidden slide, 1 slide with notes, 5 words, 2 paragraphs",
			"Not saved yet",
		]);
		const { bytes } = await tool.save();
		expect(statisticsTexts()[1]).toBe(`File size: ${Math.ceil(bytes.length / 1024)} KB`);
	});

	it("replaces the counts of the file and keeps what else it says", async () => {
		await reopenWith((parts) => {
			parts["docProps/app.xml"] = (parts["docProps/app.xml"] ?? "").replace(
				"<Slides>1</Slides>",
				"<Application>Other</Application><Slides>9</Slides>",
			);
		});
		const saved = await savedPart("docProps/app.xml");
		expect(saved).toContain("<Application>Other</Application><Slides>1</Slides>");
	});
});

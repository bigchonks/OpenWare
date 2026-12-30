// @vitest-environment node
// jsdom's TextEncoder makes bytes that are no Uint8Array of these tests.

import type { JsonValue } from "@openware/tool-sdk";
import { createFakePlatform, type FakePlatform } from "@openware/tool-sdk/testing";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { clearPng } from "../../model/clear-png.ts";
import { documentPackage, notesSelection, selectInNotes } from "../../model/document.ts";
import { type OfficePackage, relationshipsOf } from "../../model/package.ts";

type Tool = Awaited<ReturnType<typeof createSession>>;
type Work = (tool: Tool) => Promise<unknown>;

const TITLE = "Title 1";
const BODY = "Content Placeholder 2";

function device(state: JsonValue = null): FakePlatform {
	return createFakePlatform({
		capabilities: ["session.state", "session.live", "storage.scratch"],
		sessionState: state,
	});
}

function picture(name: string) {
	return { name, bytes: Uint8Array.of(...clearPng(), ...new TextEncoder().encode(name)) };
}

/** The first presentation, and the files that anybody kept. */
let base: JsonValue;
let scratch: Map<string, ArrayBuffer>;

/** A session on the state given, after `work` in it. */
async function worked(state: JsonValue, work: Work) {
	const platform = device(state);
	for (const [path, data] of scratch) platform.scratch.set(path, data);
	const tool = await createSession(platform.openware);
	await work(tool);
	for (const [path, data] of platform.scratch) scratch.set(path, data);
	return { platform, tool };
}

/** Resolves once the tool has taken in what it was told of. */
async function settled(platform: FakePlatform): Promise<void> {
	let calls = -1;
	while (calls !== platform.calls.length) {
		calls = platform.calls.length;
		await new Promise((resolve) => setTimeout(resolve, 30));
	}
}

/** What this person has after both worked on the first presentation at the same moment. */
async function together(mine: Work, theirs: Work) {
	const other = await worked(base, theirs);
	const state = other.platform.sessionState;
	const me = await worked(base, mine);
	for (const [path, data] of scratch) me.platform.scratch.set(path, data);
	me.platform.othersChange(() => state, base);
	await settled(me.platform);
	return me;
}

const nothing: Work = async () => undefined;
const slide = (tool: Tool, position: number) => tool.state().slides[position - 1];
const names = (tool: Tool, position: number) =>
	slide(tool, position)?.objects.map(({ name }) => name);

function typing(position: number, object: string, text: string, at: number | "end" = 0): Work {
	return async (tool) => {
		await tool.run("slide.select", { slide: position });
		await tool.run("text.edit", { object, at });
		await tool.run("text.type", { text });
	};
}

/** The parts that relationships lead to and that are not there. */
function lostParts(pack: OfficePackage | null): string[] {
	if (pack === null) return [];
	const owners = ["", ...pack.parts.keys()].filter((path) => !path.endsWith(".rels"));
	return owners
		.flatMap((path) => relationshipsOf(pack, path))
		.filter(({ isExternal, target }) => !isExternal && !pack.parts.has(target))
		.map(({ target }) => target);
}

beforeEach(async () => {
	scratch = new Map();
	const { platform } = await worked(null, async (tool) => {
		await tool.run("file.new");
		await tool.run("slide.new");
		await typing(2, TITLE, "Agenda")(tool);
		await typing(2, BODY, "One\nTwo\nThree")(tool);
		await tool.run("insert.pictures", { files: [picture("photo.png")] });
		await tool.run("slide.new");
	});
	base = platform.sessionState;
});

test("The selected text stays the same characters, without what others type beside it", async () => {
	const select: Work = async (tool) => {
		await tool.run("slide.select", { slide: 2 });
		await tool.run("text.edit", { object: BODY });
		await tool.run("text.select", { start: 4, end: 7 });
	};
	const type: Work = async (tool) => {
		await typing(2, BODY, "Zero\n")(tool);
		await typing(2, BODY, "!", 12)(tool);
	};
	const { tool } = await together(select, type);
	expect(tool.state().selection).toMatchObject({ editing: BODY, text: { start: 9, end: 12 } });
	await tool.run("text.type", { text: "2" });
	expect(slide(tool, 2)?.objects[1]?.text?.paragraphs.map(({ runs }) => runs[0]?.text)).toEqual([
		"Zero",
		"One",
		"2!",
		"Three",
	]);
});

test("The text cursor in the notes stays, and both keep what they typed there", async () => {
	const note = (text: string): Work => {
		return (tool) => tool.run("slide.notes", { slide: 1, text });
	};
	base = (await worked(base, note("Say hello"))).platform.sessionState;
	const mine: Work = async (tool) => {
		await note("Say hello now")(tool);
		selectInNotes({ start: 9, end: 9 });
	};
	const { tool } = await together(mine, note("First Say hello"));
	expect(slide(tool, 1)?.notes).toBe("First Say hello now");
	expect(notesSelection()).toMatchObject({ start: 15, end: 15 });
});

test("Two objects of one name keep apart, and mine stays selected", async () => {
	const draw = (shape: string): Work => {
		return async (tool) => {
			await tool.run("slide.select", { slide: 3 });
			await tool.run("shape.choose", { shape });
			await tool.run("shape.draw", { x: 100, y: 100 });
			await tool.run("shape.fill", { colour: shape === "Oval" ? "#FF0000" : "#00FF00" });
		};
	};
	const insert = (name: string): Work => {
		return async (tool) => {
			await tool.run("slide.select", { slide: 3 });
			await tool.run("insert.pictures", { files: [picture(name)] });
		};
	};
	const pictures = await together(insert("mine.png"), insert("theirs.png"));
	expect(new Set(names(pictures.tool, 3)).size).toBe(4);
	const [selected] = pictures.tool.state().selection.objects;
	expect(selected).toBeDefined();
	await pictures.tool.run("edit.delete");
	expect(names(pictures.tool, 3)).toHaveLength(3);
	expect(names(pictures.tool, 3)).not.toContain(selected);
	const shapes = await together(draw("Oval"), draw("Rectangle"));
	expect(names(shapes.tool, 3)).toHaveLength(4);
});

test("Undo takes back this person's steps one by one, and Redo makes them again", async () => {
	const mine: Work = async (tool) => {
		await typing(1, TITLE, "Mine")(tool);
		await typing(3, TITLE, "Last")(tool);
	};
	const { tool, platform } = await together(mine, typing(2, TITLE, "My "));
	const titles = () => tool.state().slides.map(({ name }) => name);
	expect(tool.state().history.undo).toHaveLength(2);
	await tool.run("edit.undo");
	expect(titles()).toEqual(["Mine", "My Agenda", "Slide 3"]);
	await tool.run("edit.undo");
	expect(titles()).toEqual(["Slide 1", "My Agenda", "Slide 3"]);
	platform.othersChange((state) => state);
	await tool.run("edit.redo");
	await tool.run("edit.redo");
	expect(titles()).toEqual(["Mine", "My Agenda", "Last"]);
	await tool.run("edit.undo-to", { step: 2 });
	expect(titles()).toEqual(["Slide 1", "My Agenda", "Slide 3"]);
});

test("A picture that one stops using while the other begins to is there", async () => {
	const remove: Work = async (tool) => {
		await tool.run("slide.select", { slide: 2 });
		await tool.run("slide.delete");
	};
	const duplicate: Work = async (tool) => {
		await tool.run("slide.select", { slide: 2 });
		await tool.run("slide.duplicate");
	};
	const { tool } = await together(remove, duplicate);
	expect(tool.state().slides.map(({ name }) => name)).toEqual(["Slide 1", "Agenda", "Slide 3"]);
	expect(lostParts(documentPackage())).toEqual([]);
	await tool.save();
});

test("A slide added while the other changes the theme keeps its layout", async () => {
	const restyle: Work = (tool) => tool.run("design.theme", { theme: "Slate", apply: "all" });
	const add: Work = async (tool) => {
		await tool.run("slide.select", { slide: 3 });
		await tool.run("slide.new");
		await tool.run("text.edit", { object: TITLE });
		await tool.run("text.type", { text: "New" });
	};
	for (const [mine, theirs] of [
		[restyle, add],
		[add, restyle],
	] as const) {
		const { tool } = await together(mine, theirs);
		expect(slide(tool, 4)?.name).toBe("New");
		expect(lostParts(documentPackage())).toEqual([]);
		await tool.open([await tool.save()]);
		expect(tool.state().slides).toHaveLength(4);
	}
});

test("A link to a slide that the other deleted goes, and the slide stays deleted", async () => {
	const link: Work = async (tool) => {
		await tool.run("slide.select", { slide: 2 });
		await tool.run("object.select", { objects: [BODY] });
		await tool.run("insert.link", { slide: 3 });
	};
	const remove: Work = async (tool) => {
		await tool.run("slide.select", { slide: 3 });
		await tool.run("slide.delete");
	};
	for (const [mine, theirs] of [
		[link, remove],
		[remove, link],
	] as const) {
		const { tool } = await together(mine, theirs);
		expect(tool.state().slides).toHaveLength(2);
		expect(lostParts(documentPackage())).toEqual([]);
	}
});

test("Two people who write the first notes make one notes master", async () => {
	const { tool } = await together(
		(own) => own.run("slide.notes", { slide: 1, text: "One" }),
		(other) => other.run("slide.notes", { slide: 2, text: "Two" }),
	);
	expect(tool.state().slides.map(({ notes }) => notes)).toEqual(["One", "Two", ""]);
	const pack = documentPackage();
	const kinds = pack === null ? [] : relationshipsOf(pack, "ppt/presentation.xml");
	expect(kinds.filter(({ kind }) => kind === "notesMaster")).toHaveLength(1);
});

test("Each stays in their own view, and says nothing back of it", async () => {
	const { tool, platform } = await together(
		(own) => own.run("view.slide-sorter"),
		(other) => other.run("view.outline"),
	);
	expect(tool.state().view).toBe("slide-sorter");
	const saves = platform.sessionSaves.length;
	platform.othersChange((state) => state);
	await settled(platform);
	expect(platform.sessionSaves).toHaveLength(saves);
});

test("The cell being edited stays the same one as rows are put in above it", async () => {
	const { platform } = await worked(base, async (tool) => {
		await tool.run("slide.select", { slide: 1 });
		await tool.run("table.insert", { rows: 2, columns: 2 });
		await tool.run("text.type", { text: "Top" });
	});
	base = platform.sessionState;
	const edit: Work = async (tool) => {
		await tool.run("slide.select", { slide: 1 });
		await tool.run("text.edit", { object: "Table 3", cell: [1, 1] });
	};
	const { tool } = await together(edit, async (other) => {
		await edit(other);
		await other.run("table.insert-row-above");
	});
	await tool.run("text.type", { text: "!" });
	const cells = slide(tool, 1)?.objects.find(({ kind }) => kind === "table")?.table?.cells;
	const readings = cells?.map(([cell]) => cell?.text.paragraphs[0]?.runs[0]?.text ?? "");
	expect(readings).toEqual(["", "Top!", ""]);
});

test("The show stays at its slide where others put one in before it", async () => {
	const { tool } = await together(
		async (own) => {
			await own.run("slide.select", { slide: 2 });
			await own.run("show.from-current");
		},
		async (other) => {
			await other.run("slide.select", { slide: 1 });
			await other.run("slide.new");
		},
	);
	expect(tool.state().show?.slide).toBe(3);
	await tool.run("show.end");
	expect(tool.state().current).toBe(3);
});

test("A command that is still running is done before what others changed shows", async () => {
	const other = await worked(base, typing(2, TITLE, "My "));
	const { platform, tool } = await worked(base, nothing);
	const inserting = tool.run("insert.pictures", { files: [picture("late.png")] });
	platform.othersChange(() => other.platform.sessionState, base);
	await inserting;
	await settled(platform);
	expect(slide(tool, 2)?.name).toBe("My Agenda");
	expect(slide(tool, 1)?.objects.at(-1)?.kind).toBe("picture");
});

test("A state that holds no presentation changes nothing", async () => {
	const { platform, tool } = await worked(base, nothing);
	platform.othersChange(() => ({ parts: 3 }));
	await settled(platform);
	expect(tool.state().slides).toHaveLength(3);
	expect(tool.state().problem).toBeNull();
});

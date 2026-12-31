// @vitest-environment node
// jsdom's TextEncoder makes bytes that are no Uint8Array of these tests.

import type { JsonValue, OtherPerson } from "@openware/tool-sdk";
import { createFakePlatform, type FakePlatform } from "@openware/tool-sdk/testing";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

const TITLE = "Title 1";
const GRACE = { id: "1", name: "Grace", colour: "#0b7285" };

let platform: FakePlatform;
let tool: Awaited<ReturnType<typeof createSession>>;

const told = () => platform.place as { slide: string } & Record<string, JsonValue>;
const show = (place: JsonValue, person: Omit<OtherPerson, "place"> = GRACE) =>
	platform.showPeople([{ ...person, place }]);
const settled = () => new Promise((resolve) => setTimeout(resolve, 60));

beforeEach(async () => {
	platform = createFakePlatform({
		capabilities: ["session.state", "session.live", "storage.scratch"],
	});
	tool = await createSession(platform.openware);
	await tool.run("file.new");
	await tool.run("slide.new");
	await tool.run("text.edit", { object: TITLE });
	await tool.run("text.type", { text: "Agenda" });
});

test("Tells others of the current slide, the selected objects and the text cursor", async () => {
	expect(told()).toEqual({
		slide: expect.stringMatching(/^ppt\/slides\//),
		objects: [TITLE],
		text: { start: 6, end: 6, isBackward: false },
	});
	await tool.run("text.select", { start: 1, end: 3, backward: true });
	expect(told().text).toEqual({ start: 1, end: 3, isBackward: true });
	await tool.run("object.select", { objects: [TITLE] });
	expect(told()).toEqual({ slide: told().slide, objects: [TITLE] });
	await tool.run("select.none");
	expect(told()).toEqual({ slide: told().slide, objects: [] });
	await tool.run("view.slide-master");
	expect(platform.place).toBeNull();
});

test("Tells others of the cell of a table that is edited", async () => {
	await tool.run("table.insert", { rows: 2, columns: 2 });
	const table = tool.state().selection.objects[0] ?? "";
	await tool.run("text.edit", { object: table, cell: [2, 1] });
	expect(told()).toMatchObject({ objects: [table], cell: { row: 2, column: 1 } });
	show(platform.place);
	expect(tool.state().others).toMatchObject([{ editing: table, text: { start: 0, end: 0 } }]);
});

test("Keeps another person's text cursor beside the same characters as this one types", async () => {
	show({ slide: told().slide, objects: [TITLE], text: { start: 6, end: 6, isBackward: false } });
	const [first] = tool.state().others;
	expect(first).toEqual({
		...{ name: "Grace", colour: GRACE.colour, slide: 2 },
		...{ objects: [], editing: TITLE, text: { start: 6, end: 6 } },
	});
	await tool.run("text.edit", { object: TITLE, at: 0 });
	await tool.run("text.type", { text: "My " });
	expect(tool.state().others).toMatchObject([{ text: { start: 9, end: 9 } }]);
	// Somebody else moves, and Grace is told of again where she was.
	platform.showPeople([
		{
			...GRACE,
			place: {
				slide: told().slide,
				objects: [TITLE],
				text: { start: 6, end: 6, isBackward: false },
			},
		},
		{ id: "2", name: "Alan", colour: "#a14a00", place: null },
	]);
	expect(tool.state().others).toMatchObject([
		{ text: { start: 9, end: 9 } },
		{ name: "Alan", slide: null, objects: [], editing: null, text: null },
	]);
});

test("Shows nothing of a person on a slide or an object that is gone, or of a place that is none", async () => {
	await tool.run("table.insert", { rows: 2, columns: 2 });
	await tool.run("object.select", { objects: [tool.state().selection.editing ?? ""] });
	show(platform.place);
	expect(tool.state().others[0]?.objects).toHaveLength(1);
	await tool.run("edit.delete");
	expect(tool.state().others).toMatchObject([{ slide: 2, objects: [] }]);
	await tool.run("slide.delete");
	await tool.run("slide.delete");
	expect(tool.state().others).toMatchObject([{ slide: null, objects: [] }]);
	for (const place of ["here", 7, { slide: 4 }, { slide: "x", objects: 3, text: "a" }] as const) {
		show(place as JsonValue);
		expect(tool.state().others).toMatchObject([{ slide: null, text: null }]);
	}
	platform.showPeople([]);
	expect(tool.state().others).toEqual([]);
});

test("Tells anew of a text cursor that others' changes moved", async () => {
	platform.othersChange((state) =>
		JSON.parse(JSON.stringify(state).replace(">Agenda<", ">The Agenda<")),
	);
	await settled();
	expect(told().text).toEqual({ start: 10, end: 10, isBackward: false });
});

// @vitest-environment node
// jsdom has a TextEncoder of another realm, whose bytes are no Uint8Array of the tests.

import type { JsonValue } from "@openware/tool-sdk";
import { createFakePlatform } from "@openware/tool-sdk/testing";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { othersOnPage } from "./state.ts";

const GRACE = { id: "1", name: "Grace", colour: "#0b7285" };

let platform: ReturnType<typeof createFakePlatform>;
let session: Awaited<ReturnType<typeof createSession>>;

beforeEach(async () => {
	platform = createFakePlatform({
		capabilities: ["session.state", "session.live", "storage.scratch"],
	});
	session = await createSession(platform.openware);
	await session.run("text.type", { text: "One\nTwo\nThree" });
});

const show = (place: JsonValue) => platform.showPeople([{ ...GRACE, place }]);
const others = () => session.state().others;
const cursor = (paragraph: number, offset: number) => ({
	kind: "text",
	in: null,
	anchor: { paragraph, offset },
	head: { paragraph, offset },
});

test("Tells others of the text cursor, the selected text, cells and objects", async () => {
	expect(platform.place).toEqual(cursor(3, 5));
	await session.run("text.select", { paragraph: 1, start: 1, end: 3 });
	expect(platform.place).toMatchObject({ anchor: { offset: 1 }, head: { offset: 3 } });
	await session.run("text.place", { paragraph: 3, offset: 5 });
	await session.run("table.insert", { rows: 2, columns: 2 });
	await session.run("table.select", { what: "row", table: 1, row: 2, column: 1 });
	expect(platform.place).toMatchObject({ kind: "cells", head: { table: 1, row: 2, column: 2 } });
	show(platform.place);
	expect(others()).toMatchObject([
		{
			cells: [
				{ row: 2, column: 1 },
				{ row: 2, column: 2 },
			],
		},
	]);
	expect(othersOnPage(0)).toMatchObject([{ text: [{ page: 0 }, { page: 0 }], cursor: undefined }]);
});

test("Keeps another person's text cursor beside the same characters as this one types", async () => {
	show(cursor(2, 3));
	expect(others()).toEqual([
		{
			...{ name: "Grace", colour: GRACE.colour, cells: [], objects: [] },
			cursor: { in: null, paragraph: 2, offset: 3 },
			ranges: [{ in: null, paragraph: 2, start: 3, to: 2, end: 3 }],
		},
	]);
	const before = othersOnPage(0)[0]?.cursor;
	await session.run("text.place", { paragraph: 1, offset: 0 });
	await session.run("text.type", { text: "Zero\n" });
	expect(others()[0]?.cursor).toEqual({ in: null, paragraph: 3, offset: 3 });
	expect(othersOnPage(0)[0]?.cursor?.top).toBeGreaterThan(before?.top ?? Number.NaN);
	// Told again of the same place, as when somebody else moved, it stays where it went.
	show(cursor(2, 3));
	expect(others()[0]?.cursor).toEqual({ in: null, paragraph: 3, offset: 3 });
	show(cursor(2, 2));
	expect(others()[0]?.cursor).toEqual({ in: null, paragraph: 2, offset: 2 });
});

test("Shows nothing of a place that is not in the document", () => {
	const cell = { table: 4, row: 1, column: 1 };
	for (const place of [
		null,
		"here",
		{ kind: "text" },
		{ ...cursor(1, 0), in: cell },
		{ kind: "cells", cells: [cell], anchor: cell, head: cell },
	]) {
		show(place as JsonValue);
		expect(others()).toEqual([
			{ name: "Grace", colour: GRACE.colour, cursor: null, ranges: [], cells: [], objects: [] },
		]);
	}
	show({ kind: "objects", names: ["Gone"] });
	expect(othersOnPage(0)).toMatchObject([{ objects: [], cursor: undefined }]);
	show(cursor(99, 99));
	expect(others()[0]?.cursor).toEqual({ in: null, paragraph: 3, offset: 5 });
	platform.showPeople([]);
	expect(others()).toEqual([]);
});

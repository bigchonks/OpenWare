import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parse } from "yaml";
import type { PressShortcut } from "../../../packages/tool-sdk/src/headless/index.ts";
import { ROOT } from "../../harness/validation.ts";
import { newDocument, openFixture } from "./support.ts";
import { sameKeys, shortcuts, typedKeys } from "./support-files.ts";

/** Every shortcut the spec gives a command, each set of keys once. */
function specShortcuts(): string[] {
	const spec = parse(readFileSync(join(ROOT, "product/spec/press.yaml"), "utf8")) as {
		features: { commands?: { shortcut?: string[] }[] }[];
	};
	const keys = spec.features.flatMap((feature) =>
		(feature.commands ?? []).flatMap((command) => command.shortcut ?? []),
	);
	return [...new Set(keys)];
}

/** Expects each shortcut to be listed with an action that matches. */
function expectListed(list: readonly PressShortcut[], expected: readonly [string, RegExp][]): void {
	for (const [keys, action] of expected) {
		const actions = list.filter((item) => sameKeys(item.keys, keys)).map((item) => item.action);
		expect(actions.join(", "), `what ${keys} does`).toMatch(action);
	}
}

test("press.shortcut-help.open", async () => {
	const tool = await openFixture("report.docx");
	expectListed(await shortcuts(tool, "help.keyboard-shortcuts"), [
		["Ctrl+X", /cut/i],
		["Ctrl+C", /copy/i],
		["Ctrl+V", /paste/i],
		["Ctrl+Z", /undo/i],
		["Ctrl+B", /bold/i],
		["Ctrl+F", /find/i],
		["Ctrl+S", /save/i],
	]);
});

test("press.shortcut-help.category", async () => {
	const tool = await newDocument();
	await tool.run("help.keyboard-shortcuts");
	const category = "Moving and selecting";
	const list = await shortcuts(tool, "help.shortcuts-category", { category });
	expectListed(list, [
		["Ctrl+A", /select all/i],
		["F8", /extend selection/i],
		["Ctrl+Shift+F8", /column selection/i],
		["Shift+F5", /./],
	]);
	expect(list.filter((item) => sameKeys(item.keys, "Ctrl+B"))).toEqual([]);
});

test("press.shortcut-help.search", async () => {
	const tool = await newDocument();
	const opened = await shortcuts(tool, "help.keyboard-shortcuts");
	const type = (text: string) => shortcuts(tool, "help.search-shortcuts", { text });
	expectListed(await type("select all"), [["Ctrl+A", /^select all$/i]]);
	const column = await type("ctrl+shift+f8");
	expect(column).toHaveLength(1);
	expectListed(column, [["Ctrl+Shift+F8", /column selection/i]]);
	expect(await type("")).toEqual(opened);
});

test("press.shortcut-help.complete", async () => {
	const tool = await newDocument();
	await tool.run("help.keyboard-shortcuts");
	const isListed = async (keys: string) => {
		for (const text of typedKeys(keys)) {
			const found = await shortcuts(tool, "help.search-shortcuts", { text });
			if (found.some((item) => sameKeys(item.keys, keys))) return true;
		}
		return false;
	};
	const missing: string[] = [];
	for (const keys of specShortcuts()) if (!(await isListed(keys))) missing.push(keys);
	expect(missing, "shortcuts the dialog does not list").toEqual([]);
});

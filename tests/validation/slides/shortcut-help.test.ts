import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parse } from "yaml";
import type { SlidesShortcutList } from "../../../packages/tool-sdk/src/headless/index.ts";
import { ROOT } from "../../harness/validation.ts";
import { newPresentation, openFixture, type Slides } from "./support.ts";

async function shortcuts(
	tool: Slides,
	command: string,
	args?: Record<string, unknown>,
): Promise<SlidesShortcutList> {
	return (await tool.run(command, args)) as SlidesShortcutList;
}

/** Every shortcut the spec gives a command, each set of keys once. */
function specShortcuts(): string[] {
	const spec = parse(readFileSync(join(ROOT, "product/spec/slides.yaml"), "utf8")) as {
		features: { commands?: { shortcut?: string[] }[] }[];
	};
	const keys = spec.features.flatMap((feature) =>
		(feature.commands ?? []).flatMap((command) => command.shortcut ?? []),
	);
	return [...new Set(keys)];
}

test("slides.shortcut-help.open", async () => {
	const tool = await openFixture("deck.pptx");
	const list = await shortcuts(tool, "help.keyboard-shortcuts");
	expect(list.category).toBe("Frequently used");
	const expected: [string, RegExp][] = [
		["Ctrl+X", /cut/i],
		["Ctrl+C", /copy/i],
		["Ctrl+V", /paste/i],
		["Ctrl+Z", /undo/i],
		["Ctrl+Y", /redo/i],
		["Ctrl+M", /new slide/i],
		["Alt+Q", /search/i],
	];
	for (const [keys, action] of expected) {
		const item = list.shortcuts.find((shortcut) => shortcut.keys === keys);
		expect(item?.action, `what ${keys} does`).toMatch(action);
	}
});

test("slides.shortcut-help.category", async () => {
	const tool = await newPresentation();
	await tool.run("help.keyboard-shortcuts");
	const list = await shortcuts(tool, "help.shortcuts-category", { category: "Comments" });
	expect(list.category).toBe("Comments");
	expect(list.shortcuts.map(({ action, keys }) => ({ action, keys }))).toEqual(
		expect.arrayContaining([
			{ action: "New Comment", keys: "Ctrl+Alt+M" },
			{ action: "Show or hide the Comments pane", keys: "Alt+Shift+C" },
			{ action: "Post a comment or a reply or save an edit", keys: "Ctrl+Enter" },
		]),
	);
});

test("slides.shortcut-help.search", async () => {
	const tool = await newPresentation();
	const opened = await shortcuts(tool, "help.keyboard-shortcuts");
	const found = await shortcuts(tool, "help.search-shortcuts", { text: "unformatted" });
	expect(found.shortcuts.map(({ action, keys }) => ({ action, keys }))).toEqual([
		{ action: "Paste text, unformatted", keys: "Ctrl+Shift+V" },
	]);
	const cleared = await shortcuts(tool, "help.search-shortcuts", { text: "" });
	expect(cleared.category).toBe("Frequently used");
	expect(cleared.shortcuts).toEqual(opened.shortcuts);
});

test("slides.shortcut-help.complete", async () => {
	const tool = await newPresentation();
	await tool.run("help.keyboard-shortcuts");
	const missing: string[] = [];
	for (const keys of specShortcuts()) {
		const found = await shortcuts(tool, "help.search-shortcuts", { text: keys });
		if (!found.shortcuts.some((shortcut) => shortcut.keys === keys)) missing.push(keys);
	}
	expect(missing, "shortcuts the dialog does not list").toEqual([]);
});

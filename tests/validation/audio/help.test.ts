import { expect, test } from "vitest";
import type {
	AudioAbout,
	AudioShortcutRow,
} from "../../../packages/tool-sdk/src/headless/index.ts";
import { emptyEditor } from "./support.ts";

test("audio.help.shortcuts", async () => {
	const tool = await emptyEditor();
	const rows = (await tool.run("help.keyboard-shortcuts", {
		search: "Trim",
	})) as AudioShortcutRow[];
	const trim = rows.find((row) => row.name === "Trim Audio");
	expect(trim, "a Trim Audio row").toBeDefined();
	expect(trim?.shortcuts).toContain("Ctrl+T");
	// Search keeps only the rows whose name or shortcut holds it.
	const others = rows.filter((row) => !/trim/i.test([row.name, ...row.shortcuts].join(" ")));
	expect(others, "rows without Trim").toEqual([]);
});

test("audio.help.about", async () => {
	const tool = await emptyEditor();
	const about = (await tool.run("help.about")) as AudioAbout;
	expect(about.name).toMatch(/audio editor/i);
	expect(about.version).toMatch(/\d+\.\d+/);
});

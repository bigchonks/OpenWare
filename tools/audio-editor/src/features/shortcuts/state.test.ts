import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { commandRows, importShortcuts, shortcutsXml } from "./state.ts";

test("Set takes a shortcut written in any order only once asked, a restart keeps it, and Export and Import carry it", async () => {
	const tool = createSession();
	const set = { command: "edit.copy", shortcut: "Alt+Shift+X" };
	await expect(tool.run("shortcut.set", set)).rejects.toThrow(/assigned to Cut and leave gap/);
	await tool.run("shortcut.set", { ...set, inUse: "cancel" });
	expect(tool.state().shortcuts["edit.copy"]).toEqual(["Ctrl+C"]);
	await tool.run("shortcut.set", { ...set, inUse: "move" });
	await tool.run("app.restart");
	expect(tool.state().shortcuts["edit.copy"]).toEqual(["Alt+Shift+X"]);
	expect(tool.state().shortcuts["edit.labeled-cut-leave-gap"]).toBeUndefined();
	expect(commandRows("key", "alt+shift+x")[0]?.option).toBe("Edit > Copy, Alt+Shift+X");
	const saved = shortcutsXml();
	await tool.run("shortcuts.defaults");
	importShortcuts(saved);
	expect(tool.state().shortcuts["edit.copy"]).toEqual(["Alt+Shift+X"]);
});

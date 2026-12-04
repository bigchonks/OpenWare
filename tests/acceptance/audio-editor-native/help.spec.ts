import { NativeLocator } from "@openware/e2e/native";
import { type App, choose, dialog, expect, test } from "./support.ts";

/**
 * The names of every object in `scope`, in tree order, one per line: the text a person reads there,
 * whatever role each piece of it has.
 */
async function shownText(app: App, scope: NativeLocator): Promise<string> {
	const everything = new NativeLocator(app.atspi, () => scope.all(), { name: /\S/ });
	return (await everything.names()).join("\n");
}

test("audio.help.shortcuts", async ({ app }) => {
	await choose(app, "Help", "Keyboard Shortcuts");
	const window = dialog(app, "Keyboard Shortcuts");
	await window.waitFor("visible");
	await window.getByRole("textbox", { name: "Search" }).fill("Trim", "");
	await expect.poll(() => shownText(app, window)).toMatch(/Trim Audio[\s,]*Ctrl\+T\b/);
});

test("audio.help.about", async ({ app }) => {
	await choose(app, "Help", "About");
	const window = dialog(app, "About");
	await window.waitFor("visible");
	await expect.poll(() => shownText(app, window)).toMatch(/audio editor/i);
	expect(await shownText(app, window)).toMatch(/\d+\.\d+/);
});

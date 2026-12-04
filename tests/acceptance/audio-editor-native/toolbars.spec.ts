import type { NativeLocator } from "@openware/e2e/native";
import { type App, button, choose, expect, test } from "./support.ts";

function toolbar(app: App, name: string): NativeLocator {
	return app.getByRole("toolbar", { name });
}

async function expectShown(app: App, name: string, shown: boolean): Promise<void> {
	await expect
		.poll(() => toolbar(app, name).isVisible(), { message: `${name} toolbar` })
		.toBe(shown);
}

test("audio.toolbars.show", async ({ app }) => {
	await expectShown(app, "Transport", true);
	expect(await toolbar(app, "Cut/Copy/Paste").isVisible()).toBe(false);
	await choose(app, "View", "Toolbars", "Cut/Copy/Paste Toolbar");
	await expectShown(app, "Cut/Copy/Paste", true);
	const shown = toolbar(app, "Cut/Copy/Paste");
	for (const name of ["Cut", "Copy", "Paste", "Delete"]) {
		await expect.poll(() => button(shown, name).isVisible(), { message: name }).toBe(true);
	}
});

test("audio.toolbars.reset", async ({ app }) => {
	await choose(app, "View", "Toolbars", "Edit Toolbar");
	await expectShown(app, "Edit", false);
	await choose(app, "View", "Toolbars", "Cut/Copy/Paste Toolbar");
	await expectShown(app, "Cut/Copy/Paste", true);

	await app.close();
	const again = await app.reopen();
	await expectShown(again, "Transport", true);
	await expectShown(again, "Cut/Copy/Paste", true);
	expect(await toolbar(again, "Edit").isVisible()).toBe(false);
	await choose(again, "View", "Toolbars", "Reset Toolbars");
	await expectShown(again, "Edit", true);
	await expectShown(again, "Cut/Copy/Paste", false);
	await again.kill();
});

import type { NativeLocator } from "@openware/e2e/native";
import {
	type App,
	button,
	choose,
	chooseFiles,
	dialog,
	expectSpans,
	importEach,
	test,
} from "./support.ts";

async function importWithLabels(app: App): Promise<void> {
	await importEach(app, "tone.wav");
	await choose(app, "File", "Import", "Labels");
	await chooseFiles(app, ["labels.txt"]);
	await expectSpans(app, "labels", ["Intro, 0.200 s", "Verse, 0.500 to 0.800 s"]);
}

async function openLabelEditor(app: App): Promise<NativeLocator> {
	await choose(app, "Edit", "Labels", "Label Editor");
	const window = dialog(app, "Label Editor");
	await window.waitFor("visible");
	return window;
}

function row(window: NativeLocator, number: number): NativeLocator {
	return window.getByRole("group", { name: `Label ${number}` });
}

/** Edits a cell of a Label Editor row: a double-click opens it for typing and Tab keeps the text. */
async function editCell(rowGroup: NativeLocator, name: string, value: string): Promise<void> {
	const cell = rowGroup.getByRole("textbox", { name });
	await cell.dblclick();
	await cell.fill(value, "Tab");
}

test("audio.label-editor.edit", async ({ app }) => {
	await importWithLabels(app);
	const window = await openLabelEditor(app);
	await editCell(row(window, 2), "Label", "Chorus");
	await editCell(row(window, 2), "End Time", "0.9");
	await button(window, "OK").click();
	await window.waitFor("hidden");
	await expectSpans(app, "labels", ["Intro, 0.200 s", "Chorus, 0.500 to 0.900 s"]);
});

test("audio.label-editor.delete", async ({ app }) => {
	await importWithLabels(app);
	const window = await openLabelEditor(app);
	await row(window, 1).getByRole("textbox", { name: "Label" }).click();
	await button(window, "Delete").click();
	await button(window, "OK").click();
	await window.waitFor("hidden");
	await expectSpans(app, "labels", ["Verse, 0.500 to 0.800 s"]);
});

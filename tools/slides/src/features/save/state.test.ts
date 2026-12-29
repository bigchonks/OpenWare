// @vitest-environment node
import { beforeEach, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { documentName, hasFile, hasUnsavedChanges } from "../../model/document.ts";
import {
	closeSaveAs,
	requestSaveAs,
	saveAsAsked,
	saveAsProblem,
	saveFile,
	submitSaveAs,
} from "./state.ts";

let session = createSession();

/** An Openware whose files.save answers `reply`, with the names it was given. */
function host(reply: () => Promise<boolean>) {
	const names: string[] = [];
	const files = {
		save: ({ name }: { name: string }) => {
			names.push(name);
			return reply();
		},
	};
	return {
		names,
		session,
		openware: { files } as unknown as Parameters<typeof saveFile>[0]["openware"],
	};
}

beforeEach(async () => {
	session = createSession();
	await session.run("file.new");
	await session.run("slide.new");
});

const settings = (typed = {}) =>
	session.run("dialog.settings", { command: "save", settings: typed });

it("opens Save As on the first slide's title, and on the file's name once saved", async () => {
	expect(await settings()).toEqual({ name: "Presentation1", format: "pptx" });
	await session.run("slide.select", { slide: 1 });
	await session.run("text.edit", { object: "Title 1" });
	await session.run("text.type", { text: "Q1/Q2 plan" });
	expect(await settings()).toEqual({ name: "Q1 Q2 plan", format: "pptx" });
	await session.save({ name: "talk", format: "ppsx" });
	expect(await settings()).toEqual({ name: "talk", format: "ppsx" });
	expect(await settings({ name: "deck" })).toEqual({ name: "deck", format: "ppsx" });
	await expect(settings({ format: "doc" })).rejects.toThrow("format");
});

it("asks for a name the first time and saves under it after that", async () => {
	const shell = host(async () => true);
	const saved = saveFile(shell);
	expect(saveAsAsked()).not.toBeNull();
	await submitSaveAs(shell, { name: "deck", format: "potx" });
	expect(await saved).toBe(true);
	expect(await saveFile(shell)).toBe(true);
	expect(shell.names).toEqual(["deck.potx", "deck.potx"]);
	expect(hasUnsavedChanges()).toBe(false);
});

it("keeps the dialog open with a problem for a name no file can have", async () => {
	const shell = host(async () => true);
	const saved = requestSaveAs();
	await submitSaveAs(shell, { name: "a:b", format: "pptx" });
	expect(saveAsProblem()).toContain("file name");
	expect(session.state().problem).toBeNull();
	expect(shell.names).toEqual([]);
	closeSaveAs(false);
	expect(await saved).toBe(false);
});

it("leaves the presentation unsaved when its file is not written", async () => {
	const failing = async () => {
		throw new Error("No room");
	};
	for (const reply of [async () => false, failing]) {
		void requestSaveAs();
		await submitSaveAs(host(reply), { name: "deck", format: "ppsx" });
		expect([documentName(), hasFile(), hasUnsavedChanges()]).toEqual([
			"Presentation1",
			false,
			true,
		]);
		expect(await settings()).toEqual({ name: "Presentation1", format: "pptx" });
		closeSaveAs(false);
	}
});

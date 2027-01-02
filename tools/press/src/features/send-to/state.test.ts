// @vitest-environment node
// jsdom has a TextEncoder of another realm, whose bytes are no Uint8Array of the tests.

import type { PressSent } from "@openware/tool-sdk/headless";
import { createFakePlatform } from "@openware/tool-sdk/testing";
import { PDFDocument } from "pdf-lib";
import { expect, onTestFinished, test, vi } from "vitest";
import { createSession } from "../../headless.ts";
import { problem } from "../../model/document.ts";
import { sendToMenu } from "./state.ts";

async function sessionWith(text: string) {
	const session = await createSession();
	await session.run("text.type", { text });
	return session;
}

/** Runs the items of File > Send To against a platform where the app `sendsTo` takes the files. */
async function menuOf(sendsTo: string | null, capabilities: readonly "files.send"[]) {
	const platform = createFakePlatform({ capabilities: [...capabilities], sendsTo });
	const session = await sessionWith("Plan");
	const { submenu = [] } = sendToMenu({ openware: platform.openware, session });
	const choose = (label: string) => submenu.find((item) => item.label === label)?.run?.();
	return { platform, choose, session };
}

test("Sending resolves with the file as Save writes it, and leaves the document unsaved", async () => {
	// Every file says when it was written.
	vi.useFakeTimers({ toFake: ["Date"] });
	onTestFinished(() => void vi.useRealTimers());
	const session = await sessionWith("Plan");
	const sent = (await session.run("file.send-to")) as PressSent;
	expect(sent).toMatchObject({ app: null, name: "Document1.docx", pages: 1 });
	expect(session.state().document).toMatchObject({ name: "Document1", unsaved: true });
	const saved = await session.save({ name: "Document1", format: "docx" });
	expect(sent.bytes).toEqual(saved.bytes);
});

test("A template is sent as a document of its name", async () => {
	const session = await sessionWith("Plan");
	await session.save({ name: "Letter", format: "dotx" });
	const sent = (await session.run("file.send-to", { app: "viewer" })) as PressSent;
	expect(sent).toMatchObject({ app: "viewer", name: "Letter.docx" });
	expect(session.state().document.name).toBe("Letter.dotx");
});

test("Bad input is a problem and changes nothing", async () => {
	const session = await sessionWith("Plan");
	const { body, undo } = session.state();
	for (const args of [{ as: "txt" }, { as: 1e12 }, { as: null }, { app: 7 }, { app: {} }]) {
		await expect(session.run("file.send-to", args)).rejects.toThrow(/must be/);
	}
	expect(session.state()).toMatchObject({ body, undo });
});

test("The menu hands Openware one file of its type", async () => {
	const { platform, choose } = await menuOf("Viewer", ["files.send"]);
	choose("Document");
	await expect.poll(() => platform.sent.length).toBe(1);
	choose("PDF");
	await expect.poll(() => platform.sent.length).toBe(2);
	const files = platform.sent.flatMap((each) => each.files);
	expect(files.map((file) => file.name)).toEqual(["Document1.docx", "Document1.pdf"]);
	const pdf = files.at(-1)?.data;
	const bytes = pdf instanceof Blob ? await pdf.arrayBuffer() : (pdf ?? "");
	expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
	expect(problem()).toBeNull();
});

test("A file that Openware does not take is a problem", async () => {
	const { choose, session } = await menuOf(null, []);
	choose("Document");
	await expect.poll(problem).toBe("Document1 could not be sent.");
	expect(session.state().document.unsaved).toBe(true);
});

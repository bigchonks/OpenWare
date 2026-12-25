// @vitest-environment node
import type { SlidesSent } from "@openware/tool-sdk/headless";
import { createFakePlatform } from "@openware/tool-sdk/testing";
import { beforeEach, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { hasUnsavedChanges } from "../../model/document.ts";
import { cancelSend, hasSlidesToSend, isMakingPdf, requestSend } from "./state.ts";

let session = createSession();

async function send(args = {}): Promise<SlidesSent> {
	return (await session.run("file.send-to", args)) as SlidesSent;
}

beforeEach(async () => {
	session = createSession();
	await session.run("file.new");
	await session.run("slide.new");
});

it("sends a presentation by default, and leaves it unsaved under its name", async () => {
	const sent = await send({ app: "deck-viewer" });
	expect([sent.app, sent.name, sent.count]).toEqual(["deck-viewer", "Presentation1.pptx", 2]);
	expect(hasUnsavedChanges()).toBe(true);
	expect(session.state().presentation?.name).toBe("Presentation1");
});

it("sends a template as a presentation, and leaves it a template", async () => {
	await session.save({ name: "deck", format: "potx" });
	expect((await send()).name).toBe("deck.pptx");
	expect((await session.save()).name).toBe("deck.potx");
});

it("sends the slides that are not hidden as a PDF", async () => {
	await session.run("slide.hide");
	const sent = await send({ as: "pdf" });
	expect([sent.app, sent.name, sent.count]).toEqual([null, "Presentation1.pdf", 1]);
});

it("has no PDF to send without slides to show", async () => {
	await session.run("slide.select-all");
	await session.run("slide.hide");
	await expect(send({ as: "pdf" })).rejects.toThrow("There are no slides to send.");
	await session.run("slide.delete");
	expect(hasSlidesToSend()).toBe(false);
	await expect(send({ as: "pdf" })).rejects.toThrow("There are no slides to send.");
	expect((await send()).count).toBe(0);
});

it("answers wrong arguments with a problem", async () => {
	await expect(send({ as: "docx" })).rejects.toThrow("as must be one of these");
	await expect(send({ app: 7 })).rejects.toThrow("app must be text");
});

it("hands the file to Openware", async () => {
	const { openware, sent } = createFakePlatform();
	await requestSend({ openware, session }, "pptx");
	await requestSend({ openware, session }, "pdf");
	const files = sent.flatMap((each) => each.files);
	expect(files.map(({ name }) => name)).toEqual(["Presentation1.pptx", "Presentation1.pdf"]);
	expect(files[1]?.type).toBe("application/pdf");
	expect(isMakingPdf()).toBe(false);
});

it("shows a problem when Openware cannot send the file", async () => {
	const { openware } = createFakePlatform({ capabilities: [] });
	await requestSend({ openware, session }, "pptx");
	expect(session.state().problem).toBe("Slides could not send Presentation1.pptx. Try again.");
});

it("sends nothing once it is cancelled", async () => {
	const { openware, sent } = createFakePlatform();
	const sending = requestSend({ openware, session }, "pdf");
	expect(isMakingPdf()).toBe(true);
	cancelSend();
	await sending;
	expect(sent).toEqual([]);
	expect(session.state().problem).toBeNull();
});

import { expect, test } from "vitest";
import {
	find,
	newPresentation,
	numberAt,
	openFixture,
	random,
	savePptx,
	slideAt,
} from "./support.ts";
import { PAGE_PLACEHOLDERS, placeholderTypes } from "./support-design.ts";

const NOTES_PLACEHOLDERS = ["header", "slide-image", "footer", "date", "body", "page-number"];
const HANDOUT_PLACEHOLDERS = ["header", "date", "footer", "page-number"];

test("slides.other-masters.handout", async () => {
	const values = random("slides.other-masters.handout");
	const position = values.int(1, 3);
	const layout = values.pick<number | "outline">([1, 2, 3, 4, 9, "outline"]);
	const tool = await openFixture("deck.pptx");
	await tool.run("slide.select", { slide: position });
	await tool.run("view.handout-master");
	expect(tool.state().view).toBe("handout-master");
	expect(tool.state().presentation.handoutMaster.slidesPerPage).toBe(6);
	expect(tool.state().status).toBe("Handout Master");
	expect(tool.state().menus.slice(0, 2)).toEqual(["Handout Master", "File"]);
	await tool.run("master.slides-per-page", { layout });
	expect(tool.state().presentation.handoutMaster.slidesPerPage).toBe(layout);
	await tool.run("master.close");
	expect(tool.state().view).toBe("normal");
	expect(tool.state().current).toBe(position);
});

test("slides.other-masters.orientation", async () => {
	const tool = await openFixture("deck.pptx");
	await tool.run("view.notes-master");
	await tool.run("master.notes-orientation", { orientation: "landscape" });
	const pptx = await savePptx(tool);
	const size = find(pptx.xml(pptx.main), "p:notesSz");
	expect([numberAt(size, "cx"), numberAt(size, "cy")]).toEqual([9144000, 6858000]);
	await tool.run("view.handout-master");
	expect(tool.state().presentation.notesOrientation).toBe("landscape");
});

test("slides.other-masters.placeholders", async () => {
	const values = random("slides.other-masters.placeholders");
	const corner = values.pick(["header", "date", "footer", "page-number"] as const);
	const position = values.pick([1, 3]);
	const tool = await openFixture("deck.pptx");
	await tool.run("view.notes-master");
	await tool.run("master.placeholder", { placeholder: corner, on: false });
	await tool.run("master.placeholder", { placeholder: "slide-image", on: false });
	await tool.run("master.close");
	await tool.run("slide.select", { slide: position });
	await tool.run("view.notes-page");
	const page = slideAt(tool, position).notesPage;
	expect(page).toContain("body");
	expect(page).not.toContain("slide-image");
	const pptx = await savePptx(tool);
	const master = pptx.related(pptx.main, "notesMaster");
	expect(master, "the saved notes master").toBeDefined();
	const saved = placeholderTypes(pptx.xml(master ?? ""));
	expect(saved).not.toContain(PAGE_PLACEHOLDERS[corner]);
	expect(saved).not.toContain("sldImg");
});

test("slides.other-masters.defaults", async () => {
	const tool = await newPresentation();
	await tool.run("view.notes-master");
	const { presentation } = tool.state();
	expect([...presentation.notesMaster.placeholders].sort()).toEqual([...NOTES_PLACEHOLDERS].sort());
	expect(presentation.notesOrientation).toBe("portrait");
	await tool.run("view.handout-master");
	const handout = tool.state().presentation.handoutMaster;
	expect([...handout.placeholders].sort()).toEqual([...HANDOUT_PLACEHOLDERS].sort());
	expect(handout.slidesPerPage).toBe(6);
	const pptx = await savePptx(tool);
	const size = find(pptx.xml(pptx.main), "p:notesSz");
	expect([numberAt(size, "cx"), numberAt(size, "cy")]).toEqual([6858000, 9144000]);
});

// @vitest-environment node
import { beforeEach, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { patterns } from "../../model/master-view.ts";
import { patternUse } from "./state.ts";

let session = createSession();

beforeEach(async () => {
	session = createSession();
	await session.run("file.new");
	await session.run("view.slide-sorter");
	await session.run("view.slide-master");
});

it("opens on the current slide's layout and goes back to the view before", async () => {
	const state = session.state();
	expect(state.masterThumbnails).toHaveLength(12);
	expect(state.masterSelection).toEqual({ master: 1, layout: "Title Slide" });
	expect(state.disabled).toContain("file.print");
	expect(state.disabled).toContain("slide.new");
	await session.run("master.close");
	expect(session.state().view).toBe("slide-sorter");
	expect(session.state().masterSelection).toBeNull();
});

it("selects a layout or the master itself, and nothing that is not there", async () => {
	await session.run("master.select", { layout: "Blank" });
	expect(session.state().masterSelection).toEqual({ master: 1, layout: "Blank" });
	for (const wrong of [{ master: 2 }, { master: "1" }, { layout: "None" }, { layout: 1 }]) {
		await expect(session.run("master.select", wrong)).rejects.toThrow();
	}
	expect(session.state().masterSelection).toEqual({ master: 1, layout: "Blank" });
	await session.run("master.select", { master: 1 });
	expect(session.state().masterSelection).toEqual({ master: 1, layout: null });
});

it("tells which slides use a layout", () => {
	const [, title, content] = patterns();
	expect(title && patternUse(title)).toBe("Used by slide 1");
	expect(content && patternUse(content)).toBe("Used by no slides");
});

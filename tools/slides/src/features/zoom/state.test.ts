// @vitest-environment node
import { beforeEach, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { pageScale, setRoom } from "../../model/zoom.ts";

let session: ReturnType<typeof createSession>;

const zoom = () => session.state().zoom;

beforeEach(async () => {
	setRoom({ width: 960, height: 540 });
	session = createSession();
	await session.run("file.new");
});

it("fits the slide until it is zoomed, and follows the room again after Fit", async () => {
	expect(zoom()).toEqual({ percent: 75, fit: true });
	await session.run("view.zoom", { percent: 200 });
	setRoom({ width: 640, height: 640 });
	expect(zoom()).toEqual({ percent: 200, fit: false });
	expect(pageScale()).toBeCloseTo(8 / 3);
	await session.run("view.fit");
	expect(zoom()).toEqual({ percent: 50, fit: true });
});

it("keeps a zoom for each view, which Normal and Outline View share", async () => {
	await session.run("view.zoom", { percent: 66 });
	await session.run("view.outline");
	expect(zoom().percent).toBe(66);
	await session.run("view.slide-sorter");
	expect(zoom()).toEqual({ percent: 100, fit: false });
	await session.run("view.zoom-out");
	await session.run("view.notes-page");
	expect(zoom().fit).toBe(true);
	await session.run("view.slide-sorter");
	expect(zoom().percent).toBe(90);
});

it("opens every presentation fitted, and always fits in Reading View", async () => {
	await session.run("view.zoom", { percent: 66 });
	await session.run("view.reading");
	await session.run("view.zoom", { percent: 10 });
	expect(zoom().fit).toBe(true);
	expect(session.state().disabled).toContain("view.zoom-in");
	await session.run("file.new", { unsaved: "discard" });
	expect(zoom()).toEqual({ percent: 75, fit: true });
});

it("answers a zoom it does not have with a problem and changes nothing", async () => {
	for (const args of [{ percent: 9 }, { percent: 1e9 }, { percent: Number.NaN }, { fit: 1 }]) {
		await expect(session.run("view.zoom", args)).rejects.toThrow();
		expect(zoom()).toEqual({ percent: 75, fit: true });
	}
});

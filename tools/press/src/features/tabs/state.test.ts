import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

let session: Session;

beforeEach(async () => {
	session = await createSession();
	await session.run("text.type", { text: "One\nTwo" });
});

function stops() {
	return session
		.state()
		.body.flatMap((block) => (block.kind === "paragraph" ? [block.tabStops] : []));
}

const left = (position: number) => ({ position, alignment: "Left", leader: "None" });
const settings = () => session.run("dialog.settings", { command: "format.tabs" });

test("Stops and the default ones are set as one step to undo", async () => {
	const { undo } = session.state();
	await session.run("select.all");
	await session.run("format.tabs", { stops: [{ position: 90 }], defaultStops: 20 });
	expect(stops()).toEqual([[left(90)], [left(90)]]);
	expect(session.state().undo).toEqual(["Tabs", ...undo]);
	expect(await settings()).toMatchObject({ stops: [left(90)], defaultStops: 20 });
	await session.run("edit.undo");
	expect(stops()).toEqual([[], []]);
	expect(await settings()).toMatchObject({ stops: [], defaultStops: 36 });
});

test("A stop of the style that is cleared comes back when it is set again", async () => {
	await session.run("style.apply", { style: "Header" });
	const [, own = []] = stops();
	expect(own.map(({ alignment }) => alignment)).toEqual(["Centre", "Right"]);
	await session.run("format.tabs", { clear: "all" });
	expect(stops()[1]).toEqual([]);
	await session.run("format.tabs", { stops: own });
	expect(stops()[1]).toEqual(own);
});

test("The dialog shows the stops that all the selected paragraphs have", async () => {
	await session.run("paragraph.add-tab", { position: 50 });
	await session.run("select.all");
	await session.run("paragraph.add-tab", { position: 90, alignment: "Bar" });
	expect(await settings()).toMatchObject({ stops: [{ position: 90, alignment: "Bar" }] });
	await session.run("paragraph.move-tab", { position: 50, to: 60 });
	expect(stops().map((each) => each.length)).toEqual([1, 2]);
	expect(session.state().undo[0]).toBe("Move Tab Stop");
});

test("What is no tab stop is a problem and changes nothing", async () => {
	const { undo } = session.state();
	const wrong = [{ stops: 3 }, { stops: [null] }, { stops: [{}] }, { clear: 5 }, { clear: ["a"] }];
	for (const args of [...wrong, { defaultStops: 0 }]) {
		await expect(session.run("format.tabs", args)).rejects.toThrow();
	}
	await expect(session.run("paragraph.add-tab", {})).rejects.toThrow("Tab stop position");
	expect(session.state().undo).toEqual(undo);
});

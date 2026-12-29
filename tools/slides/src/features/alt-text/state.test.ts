// @vitest-environment node
import { beforeEach, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

let session: ReturnType<typeof createSession>;

const object = () => session.state().slides[0]?.objects.at(-1);
const describeAs = (text: unknown) => session.run("object.alt-text", { text });

/** Starts a presentation with a rectangle on its first slide, which is selected. */
beforeEach(async () => {
	session = createSession();
	await session.run("file.new");
	await session.run("shape.draw", { shape: "Rectangle", x: 0, y: 0 });
});

it("keeps a description as it is typed, and drops it when it is emptied", async () => {
	expect(object()).toMatchObject({ altText: "", decorative: false });
	await describeAs(" A box\r\nof two lines \u0000");
	expect(object()?.altText).toBe(" A box\nof two lines ");
	await describeAs("");
	expect(object()?.altText).toBe("");
});

it("takes back a description typed letter by letter in one step", async () => {
	const steps = session.state().history.undo.length;
	for (const text of ["B", "Bo", "Box"]) await describeAs(text);
	expect(session.state().history.undo).toHaveLength(steps + 1);
	await session.run("edit.undo");
	expect(object()?.altText).toBe("");
	await session.run("edit.redo");
	expect(object()?.altText).toBe("Box");
});

it("keeps the descriptions of two objects two steps", async () => {
	await describeAs("First");
	await session.run("shape.draw", { shape: "Oval", x: 200, y: 0 });
	await describeAs("Second");
	await session.run("edit.undo");
	expect(object()).toMatchObject({ altText: "" });
	expect(session.state().slides[0]?.objects.at(-2)?.altText).toBe("First");
});

it("marks an object as decorative and back, keeping its text", async () => {
	await describeAs("Box");
	await session.run("object.decorative");
	expect(object()).toMatchObject({ altText: "Box", decorative: true });
	expect(session.state().disabled).toContain("object.alt-text");
	await session.run("object.decorative", { on: true });
	await session.run("object.decorative", { on: false });
	expect(object()).toMatchObject({ altText: "Box", decorative: false });
});

it("answers bad input with a problem and changes nothing", async () => {
	await describeAs("Box");
	for (const text of [undefined, 7, null, ["a"]]) {
		await expect(describeAs(text)).rejects.toThrow();
	}
	await expect(session.run("object.decorative", { on: "yes" })).rejects.toThrow();
	await expect(session.run("review.alt-text-pane", { on: 1 })).rejects.toThrow();
	expect(object()).toMatchObject({ altText: "Box", decorative: false });
	expect(session.state().taskPane).toBeNull();
});

it("shows and hides its pane, and waits for one object", async () => {
	await session.run("review.alt-text-pane");
	expect(session.state().taskPane).toBe("Alt Text");
	await session.run("select.none");
	expect(session.state().disabled).toEqual(
		expect.arrayContaining(["object.alt-text", "object.decorative"]),
	);
	await session.run("review.alt-text-pane");
	expect(session.state().taskPane).toBeNull();
});

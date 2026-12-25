import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

let session: Awaited<ReturnType<typeof createSession>>;

const NAME = "Rectangle 1";

const run = (command: string, args: object = {}) => session.run(command, { ...args });
const named = (name: string) => session.state().objects.find((each) => each.name === name);

/** Draws Rectangle 1 at 100, 200 pt, 150 x 100 pt. */
beforeEach(async () => {
	session = await createSession();
	await run("shape.draw", { shape: "Rectangle", x: 100, y: 200, toX: 250, toY: 300 });
});

test("Several objects turn as far as the one whose handle is dragged", async () => {
	await run("shape.draw", { shape: "Oval", x: 300, y: 200, toX: 400, toY: 300 });
	await run("object.select", { objects: ["Oval 2"] });
	await run("object.rotate-step", { direction: "right" });
	await run("object.select", { objects: [NAME, "Oval 2"] });
	await run("object.rotate-drag", { toX: 275, toY: 250 });
	expect(named(NAME)?.rotation).toBeCloseTo(90);
	expect(named("Oval 2")?.rotation).toBeCloseTo(105);
	await run("object.rotate-drag", { toX: 350, toY: 100, object: "Oval 2" });
	expect(named(NAME)?.rotation).toBeCloseTo(345);
	expect(named("Oval 2")?.rotation).toBeCloseTo(0);
});

test("Each turn is a step of Undo with its name, and a drag back to the same angle is none", async () => {
	await run("arrange.rotate-left");
	await run("arrange.flip-vertical");
	expect(named(NAME)).toMatchObject({ rotation: 90, flipH: false, flipV: true });
	await run("object.rotate-drag", { toX: 275, toY: 250 });
	expect(session.state().undo).toEqual(["Flip Vertical", "Rotate Left 90°", "Insert Shape"]);
	await run("edit.undo");
	expect(named(NAME)).toMatchObject({ rotation: 270, flipV: false });
});

test("Turning needs an object, and bad arguments change nothing", async () => {
	const before = session.state().objects;
	await expect(run("object.rotate-step", { direction: "up" })).rejects.toThrow("direction");
	await expect(run("object.rotate-drag", { toX: 1e9, toY: 1 })).rejects.toThrow();
	await expect(run("object.rotate-drag", { toX: 1 })).rejects.toThrow();
	expect(session.state().objects).toEqual(before);
	await run("select.none");
	expect(session.state().disabled).toContain("object.rotate-step");
	await run("arrange.rotate-right");
	expect(session.state().objects).toEqual(before);
});

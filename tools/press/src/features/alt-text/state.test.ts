import { strFromU8, unzipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { describedObject } from "./state.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

let session: Session;

const run = (command: string, args = {}) => session.run(command, args);
const select = (...objects: string[]) => run("object.select", { objects });
const isDisabled = (command: string) => session.state().disabled.includes(command);
const described = () => describedObject()?.altText;

async function savedXml(): Promise<string> {
	const files = unzipSync((await session.save()).bytes);
	return strFromU8(files["word/document.xml"] ?? new Uint8Array());
}

beforeEach(async () => {
	session = await createSession();
	await run("shape.draw", { shape: "Rectangle", x: 100, y: 200, toX: 180, toY: 260 });
	await run("shape.draw", { shape: "Rectangle", x: 250, y: 200, toX: 330, toY: 260 });
	await select("Rectangle 1");
});

test("A description of several lines is saved and opens again", async () => {
	await run("object.alt-text", { text: "One\r\nTwo\u0001 & three" });
	expect(await savedXml()).toContain('descr="One&#10;Two &amp; three"');
	await session.open([await session.save()]);
	await select("Rectangle 1");
	expect(described()).toBe("One\nTwo & three");
});

test("Letters typed without a pause are one step of Undo, a whole description its own", async () => {
	const before = session.state().undo.length;
	await run("object.alt-text", { text: "A red square" });
	for (const text of ["A red square.", "A red square. ", "A red square. B"]) {
		await run("object.alt-text", { text });
	}
	expect(session.state().undo).toHaveLength(before + 1);
	await run("object.alt-text", { text: "Something else" });
	expect(session.state().undo).toHaveLength(before + 2);
	await run("edit.undo");
	expect(described()).toBe("A red square. B");
	await run("edit.undo");
	expect(described()).toBe("");
});

test("Letters typed for another object are a step of their own", async () => {
	await run("object.alt-text", { text: "A" });
	const before = session.state().undo.length;
	await select("Rectangle 2");
	await run("object.alt-text", { text: "AB" });
	expect(session.state().undo).toHaveLength(before + 1);
});

test("A decorative object keeps its description, which cannot change", async () => {
	await run("object.alt-text", { text: "A square" });
	await run("object.decorative");
	expect(isDisabled("object.alt-text")).toBe(true);
	await run("object.alt-text", { text: "Other" });
	expect(describedObject()).toMatchObject({ altText: "A square", isDecorative: true });
	await session.open([await session.save()]);
	await select("Rectangle 1");
	expect(describedObject()).toMatchObject({ altText: "A square", isDecorative: true });
	await run("object.decorative");
	expect(describedObject()?.isDecorative).toBe(false);
});

test("Nothing is described while Viewing or without one object", async () => {
	await run("tracking.mode", { mode: "Viewing" });
	expect(isDisabled("object.alt-text")).toBe(true);
	expect(isDisabled("object.decorative")).toBe(true);
	await run("tracking.mode", { mode: "Editing" });
	await select("Rectangle 1", "Rectangle 2");
	expect(describedObject()).toBeUndefined();
	expect(isDisabled("object.decorative")).toBe(true);
});

test("Wrong values are problems and change nothing", async () => {
	const before = session.state().undo.length;
	await expect(run("object.alt-text")).rejects.toThrow("text must be text.");
	await expect(run("object.decorative", { on: 1 })).rejects.toThrow("on must be true or false.");
	await expect(run("review.alt-text-pane", { on: "yes" })).rejects.toThrow("true or false");
	expect(session.state().undo).toHaveLength(before);
	expect(session.state().taskPane).toBeNull();
});

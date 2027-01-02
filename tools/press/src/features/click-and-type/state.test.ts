import { strFromU8, unzipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { currentLayout } from "../../model/state.ts";
import { aimAt } from "./state.ts";

let session: Awaited<ReturnType<typeof createSession>>;

beforeEach(async () => {
	session = await createSession();
	await session.run("text.type", { text: "Fox" });
});

const click = (left: number, top: number, page?: number) =>
	session.run("text.click-and-type", { left, top, ...(page !== undefined && { page }) });
const type = (text: string) => session.run("text.type", { text });
const undone = () => session.state().undo.length;

function paragraphs() {
	return session.state().body.filter((block) => block.kind === "paragraph");
}

const texts = () => paragraphs().map(({ runs }) => runs.map(({ text }) => text).join(""));

/** The last line of the document on its page. */
function lastLine() {
	const line = currentLayout().pages.at(-1)?.lines.at(-1);
	if (line === undefined) throw new Error("The page has no line");
	return { top: line.top, bottom: line.top + line.box.height, line: line.box.line };
}

async function documentXml(): Promise<string> {
	const { bytes } = await session.save({ name: "clicked", format: "docx" });
	return strFromU8(unzipSync(bytes)["word/document.xml"] ?? new Uint8Array());
}

test("The line that reaches the place is the first one that does, as one step to undo", async () => {
	const steps = undone();
	await click(300, 400);
	expect(undone()).toBe(steps + 1);
	expect(session.state().undo[0]).toBe("Click and Type");
	const { top, bottom } = lastLine();
	expect(bottom).toBeGreaterThanOrEqual(400);
	expect(top - (bottom - top)).toBeLessThan(400);
	await session.run("edit.undo");
	expect(texts()).toEqual(["Fox"]);
});

test("Text right of the middle and near the right margin is aligned so", async () => {
	await click(500, 300);
	await type("End");
	expect(paragraphs().at(-1)).toMatchObject({ align: "right", style: "Normal" });
	expect(texts().at(-1)).toBe("End");
});

test("A tab goes to the place, past no stop that Normal has before it", async () => {
	await session.run("paragraph.align-centre");
	await click(200, 300);
	await type("Here");
	const last = paragraphs().at(-1);
	expect(last?.align).toBe("left");
	expect(last?.tabStops).toEqual([{ position: 128, alignment: "Left", leader: "None" }]);
	const word = lastLine().line.segments.find(({ text }) => text.includes("Here"));
	expect(word?.left).toBeCloseTo(128);
	expect(paragraphs()[0]?.align).toBe("centre");
});

test("The line of an empty last paragraph is used as it is", async () => {
	await type("\n");
	const { top, bottom } = lastLine();
	await click(300, (top + bottom) / 2);
	expect(texts()).toEqual(["Fox", ""]);
	expect(paragraphs().at(-1)?.align).toBe("centre");
	const steps = undone();
	await click(300, (top + bottom) / 2);
	expect(undone()).toBe(steps);
});

test("At the foot of a page as many lines are added as that has room for", async () => {
	await click(300, 769);
	expect(session.state().pages).toHaveLength(1);
	expect(lastLine().bottom).toBeGreaterThan(740);
	const steps = undone();
	await click(300, 769.5);
	await click(300, 800);
	expect(session.state().pages).toHaveLength(1);
	expect(undone()).toBe(steps);
});

test("Nothing starts over text, beside the margins, on an object or on a page before the last", async () => {
	await session.run("shape.draw", { shape: "Rectangle", x: 250, y: 300, toX: 350, toY: 400 });
	await session.run("text.place", { paragraph: 1, offset: 0 });
	const steps = undone();
	await click(300, 350);
	await click(200, lastLine().top + 2);
	await click(30, 300);
	await click(580, 300);
	expect(undone()).toBe(steps);
	await click(200, 350);
	expect(undone()).toBe(steps + 1);
	await session.run("insert.page-break");
	const after = undone();
	await click(300, 600, 1);
	expect(undone()).toBe(after);
	await expect(click(300, 300, 9)).rejects.toThrow("There is no page 9.");
});

test("New paragraphs are insertions while changes are tracked", async () => {
	await session.run("tracking.mode", { mode: "Reviewing" });
	await click(200, 200);
	expect((await documentXml()).match(/<w:ins /g)?.length).toBeGreaterThan(2);
});

test("It is off while Viewing, without the option and in a view without empty places", async () => {
	const isOff = () =>
		session.state().disabled.includes("text.click-and-type") &&
		aimAt({ page: 0, x: 300, y: 400 }) === undefined;
	expect(isOff()).toBe(false);
	await session.run("tracking.mode", { mode: "Viewing" });
	expect(isOff()).toBe(true);
	await session.run("tracking.mode", { mode: "Editing" });
	await session.run("view.draft");
	expect(isOff()).toBe(true);
	await session.run("view.print-layout");
	await session.run("file.options", { clickAndType: false });
	expect(isOff()).toBe(true);
	await session.run("file.options", { clickAndType: true });
});

test("The pointer tells how the text will be aligned", () => {
	const aims = [100, 300, 500, 580].map((x) => aimAt({ page: 0, x, y: 400 }));
	expect(aims).toEqual(["left", "centre", "right", undefined]);
});

test("It starts text in Web Layout too", async () => {
	await session.run("view.web-layout");
	await click(100, 200);
	expect(texts().length).toBeGreaterThan(2);
	await session.run("view.print-layout");
});

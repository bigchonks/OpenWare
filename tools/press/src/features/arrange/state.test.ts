import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

let session: Awaited<ReturnType<typeof createSession>>;

const MAIN = "word/document.xml";
const [BACK, MIDDLE, FRONT] = ["Rectangle 1", "Rectangle 2", "Rectangle 3"] as const;

const names = () => session.state().objects.map(({ name }) => name);
const select = (...objects: string[]) => session.run("object.select", { objects });

/** Saves the document and opens it again with every object at the same height. */
async function openWithHeight(height: number): Promise<void> {
	const files = unzipSync((await session.save()).bytes);
	const xml = strFromU8(files[MAIN] ?? new Uint8Array());
	const level = xml.replace(/relativeHeight="\d+"/g, `relativeHeight="${height}"`);
	const bytes = zipSync({ ...files, [MAIN]: strToU8(level) });
	await session.open([{ name: "level.docx", bytes }]);
}

beforeEach(async () => {
	session = await createSession();
	for (const x of [100, 200, 300]) {
		await session.run("shape.draw", { shape: "Rectangle", x, y: 200, toX: x + 150, toY: 300 });
	}
});

test("Each move is a step of Undo named after its command, and none where nothing changes", async () => {
	await select(BACK);
	await session.run("arrange.bring-to-front");
	expect(names()).toEqual([MIDDLE, FRONT, BACK]);
	await session.run("arrange.bring-forward");
	await session.run("arrange.bring-in-front-of-text");
	await session.run("edit.undo");
	expect(names()).toEqual([BACK, MIDDLE, FRONT]);
});

test("Objects behind the text have an order of their own", async () => {
	await select(MIDDLE, FRONT);
	await session.run("arrange.send-behind-text");
	expect(names()).toEqual([MIDDLE, FRONT, BACK]);
	await select(MIDDLE);
	await session.run("arrange.bring-to-front");
	expect(names()).toEqual([FRONT, MIDDLE, BACK]);
	await session.run("arrange.bring-forward");
	expect(names()).toEqual([FRONT, MIDDLE, BACK]);
});

test("An object that text goes round keeps its wrapping in front of the text", async () => {
	await select(BACK);
	await session.run("arrange.wrap", { style: "square" });
	await session.run("arrange.bring-in-front-of-text");
	expect(session.state().objects.find(({ name }) => name === BACK)?.wrapping).toBe("square");
});

test.each([0, 5, 2 ** 31 - 1])("Objects that share the height %i get an order", async (height) => {
	await openWithHeight(height);
	expect(names()).toHaveLength(3);
	const [first = "", second, third] = names();
	await select(first);
	await session.run("arrange.bring-forward");
	expect(names()).toEqual([second, first, third]);
	await session.run("arrange.bring-forward");
	expect(names()).toEqual([second, third, first]);
	await session.run("arrange.send-to-back");
	expect(names()).toEqual([first, second, third]);
});

test("The commands are disabled without a floating object and then do nothing", async () => {
	const isDisabled = () => session.state().disabled.includes("arrange.bring-to-front");
	await select(BACK);
	expect(isDisabled()).toBe(false);
	await session.run("text.place", { paragraph: 1, offset: 0 });
	expect(isDisabled()).toBe(true);
	await session.run("arrange.bring-to-front");
	expect(names()).toEqual([BACK, MIDDLE, FRONT]);
});

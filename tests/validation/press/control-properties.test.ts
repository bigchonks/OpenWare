import { expect, test } from "vitest";
import {
	dialogSettings,
	expectSettings,
	find,
	findAll,
	isOn,
	makeLine,
	newDocument,
	openFile,
	type Press,
	place,
	placeAtEnd,
	problemAfter,
	random,
	saveDocx,
	select,
	selectText,
	textAt,
	textsIn,
	writeDocx,
} from "./support.ts";
import { Cast, controlWith, insertControl, madeDate, type } from "./support-sources.ts";

const PROPERTIES = "control.properties";

/** A made-up line open with a Rich Text control round one of its words, its properties set and the cursor inside it. */
async function lockedWord(id: string, properties: Record<string, boolean>) {
	const values = random(id);
	const line = makeLine(values);
	const { text: held, start } = line.word(1, values.int(2, 6));
	const text = line.paragraph(1).text;
	const inside = start + 2;
	const tool = await openFile(line.file);
	await selectText(tool, 1, held);
	await insertControl(tool, "Rich Text");
	await place(tool, 1, inside);
	await tool.run(PROPERTIES, properties);
	await place(tool, 1, inside);
	return { tool, text, inside };
}

const lockOf = async (tool: Press) =>
	controlWith(await saveDocx(tool), "w:lock").element.attributes["w:val"];

test("press.control-properties.list", async () => {
	const values = random("press.control-properties.list");
	const cast = new Cast(values);
	const names = [cast.next(), cast.next(), cast.next()];
	const [last = "", missing] = [names[2], cast.next()];
	const value = String(values.int(3, 99));
	const items = names.map((name) => (name === last ? { name, value } : { name }));
	const tool = await newDocument();
	await insertControl(tool, "Drop-Down List");
	await tool.run(PROPERTIES, { items });
	expect(textsIn(tool)).toEqual(["Choose an item."]);
	await tool.run("control.choose", { item: last });
	expect(textsIn(tool)).toEqual([last]);
	const { element } = controlWith(await saveDocx(tool), "w:dropDownList");
	const saved = findAll(element, "w:listItem").map((item) => item.attributes);
	expect(saved.map((item) => item["w:displayText"])).toEqual(names);
	expect(saved[2]?.["w:value"]).toBe(value);
	expect(await problemAfter(tool, () => tool.run("control.choose", { item: missing }))).toBe(
		`There is no item ${missing}.`,
	);
	expect(textsIn(tool)).toEqual([last]);
});

test("press.control-properties.lock", async () => {
	const { tool, text, inside } = await lockedWord("press.control-properties.lock", {
		cannotDelete: true,
	});
	const typed = `${text.slice(0, inside)}x${text.slice(inside)}`;
	await type(tool, "x");
	expect(textsIn(tool)).toEqual([typed]);
	expect(tool.state().disabled).toContain("control.remove");
	await tool.run("control.remove").catch(() => undefined);
	expect(tool.state().contentControls).toHaveLength(1);
	await select(tool, { paragraph: 1, start: 0, end: typed.length });
	expect(await problemAfter(tool, () => tool.run("text.delete"))).toBe(
		"This content control cannot be deleted.",
	);
	expect(textsIn(tool)).toEqual([typed]);
	expect(await lockOf(tool)).toBe("sdtLocked");
});

test("press.control-properties.contents", async () => {
	const { tool, text } = await lockedWord("press.control-properties.contents", {
		cannotEdit: true,
	});
	expect(await problemAfter(tool, () => type(tool, "x"))).toBe(
		"The contents of this content control cannot be edited.",
	);
	expect(textsIn(tool)).toEqual([text]);
	await placeAtEnd(tool, 1);
	await type(tool, "x");
	expect(textsIn(tool)).toEqual([`${text}x`]);
	expect(await lockOf(tool)).toBe("contentLocked");
});

test("press.control-properties.temporary", async () => {
	const cast = new Cast(random("press.control-properties.temporary"));
	const [title, tag, typed] = [cast.next(), `${cast.next().toLowerCase()}1`, cast.next()];
	const tool = await newDocument();
	await insertControl(tool, "Rich Text");
	await tool.run(PROPERTIES, { title, tag, removeWhenEdited: true });
	const { properties } = controlWith(await saveDocx(tool), "w:temporary");
	expect(find(properties, "w:alias")?.attributes["w:val"]).toBe(title);
	expect(find(properties, "w:tag")?.attributes["w:val"]).toBe(tag);
	expect(isOn(find(properties, "w:temporary"))).toBe(true);
	await type(tool, typed);
	expect(textsIn(tool)).toEqual([typed]);
	expect(tool.state().contentControls).toEqual([]);
});

test("press.control-properties.formats", async () => {
	const { year, month, day, iso } = madeDate(random("press.control-properties.formats"));
	const name = new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" });
	const tool = await openFile({ name: "two.docx", bytes: writeDocx({ blocks: ["", ""] }) });
	await place(tool, 1);
	await insertControl(tool, "Date Picker");
	await tool.run(PROPERTIES, { dateFormat: "d MMMM yyyy" });
	await tool.run("control.set-date", { date: iso });
	await place(tool, 2);
	await insertControl(tool, "Check Box");
	await tool.run(PROPERTIES, { checkedSymbol: "2714" });
	await tool.run("control.check", { on: true });
	const written = name.format(new Date(Date.UTC(year, month - 1, day)));
	expect(textAt(tool, 1)).toBe(`${day} ${written} ${year}`);
	expect(textAt(tool, 2)).toBe("\u2714");
});

test("press.control-properties.settings", async () => {
	const tool = await newDocument();
	await insertControl(tool, "Plain Text");
	await expectSettings(tool, "press.control-properties");
	expect(await dialogSettings(tool, PROPERTIES)).toMatchObject({
		...{ showAs: "Bounding Box", cannotDelete: false, cannotEdit: false },
	});
});

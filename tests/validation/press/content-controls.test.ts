import { expect, test } from "vitest";
import {
	descendants,
	expectFrame,
	fixture,
	makeLine,
	newDocument,
	objectNamed,
	objectNames,
	openFile,
	place,
	problemAfter,
	random,
	rangeAt,
	saveDocx,
	select,
	selectText,
	textIn,
	textsIn,
} from "./support.ts";
import {
	Cast,
	controlWith,
	insertControl,
	madeDate,
	onlyControl,
	runDisabled,
	type,
} from "./support-sources.ts";

const PROMPT = "Click or tap here to enter text.";

test("press.content-controls.text", async () => {
	const name = new Cast(random("press.content-controls.text")).next();
	const tool = await newDocument();
	await insertControl(tool, "Plain Text");
	expect(textsIn(tool)).toEqual([PROMPT]);
	await type(tool, name);
	expect(textsIn(tool)).toEqual([name]);
	expect(onlyControl(tool)).toMatchObject({ kind: "Plain Text", text: name });
	const { content } = controlWith(await saveDocx(tool), "w:text");
	expect(descendants(content, "w:t").map(textIn).join("")).toBe(name);
	await selectText(tool, 1, name);
	await tool.run("text.delete");
	expect(textsIn(tool)).toEqual([PROMPT]);
	expect(onlyControl(tool).kind).toBe("Plain Text");
});

test("press.content-controls.wrap", async () => {
	const values = random("press.content-controls.wrap");
	const line = makeLine(values);
	const { text, start, end } = line.word(1, values.int(2, 6));
	const texts = [line.paragraph(1).text];
	const tool = await openFile(line.file);
	await selectText(tool, 1, text);
	await insertControl(tool, "Rich Text");
	expect(textsIn(tool)).toEqual(texts);
	const held = { in: null, paragraph: 1, start, to: 1, end };
	expect(onlyControl(tool)).toMatchObject({ kind: "Rich Text", text, ...held });
	await place(tool, 1, start + 2);
	await tool.run("control.remove");
	expect(textsIn(tool)).toEqual(texts);
	expect(tool.state().contentControls).toEqual([]);
});

test("press.content-controls.check", async () => {
	const tool = await newDocument();
	await insertControl(tool, "Check Box");
	expect(textsIn(tool)).toEqual(["\u2610"]);
	await tool.run("control.check", { on: true });
	expect(textsIn(tool)).toEqual(["\u2612"]);
	const { element } = controlWith(await saveDocx(tool), "w14:checkbox");
	const [checked] = descendants(element, "w14:checked");
	expect(["1", "true"]).toContain(checked?.attributes["w14:val"]);
	expect(tool.state().disabled).toContain("control.choose");
	await runDisabled(tool, "control.choose", { item: "Yes" });
	expect(textsIn(tool)).toEqual(["\u2612"]);
});

test("press.content-controls.date", async () => {
	const { year, month, day, iso, two } = madeDate(random("press.content-controls.date"));
	const shown = `${two(day)}/${two(month)}/${year}`;
	const tool = await newDocument();
	await insertControl(tool, "Date Picker");
	expect(textsIn(tool)).toEqual(["Click or tap to enter a date."]);
	await tool.run("control.set-date", { date: iso });
	expect(textsIn(tool)).toEqual([shown]);
	const { element } = controlWith(await saveDocx(tool), "w:date");
	expect(element.attributes["w:fullDate"]).toBe(`${iso}T00:00:00Z`);
	expect(await problemAfter(tool, () => tool.run("control.set-date", { date: "tomorrow" }))).toBe(
		"Enter a date.",
	);
	expect(textsIn(tool)).toEqual([shown]);
});

test("press.content-controls.picture", async () => {
	const tool = await newDocument();
	await insertControl(tool, "Picture");
	await tool.run("control.set-picture", { files: [fixture("photo.png")] });
	const picture = objectNamed(tool, "Picture 1");
	expect(picture).toMatchObject({ kind: "picture", wrapping: "in-line" });
	expectFrame(picture, { width: 300, height: 225 });
	const { content } = controlWith(await saveDocx(tool), "w:picture");
	expect(descendants(content, "wp:inline")).toHaveLength(1);
	expect(
		await problemAfter(tool, () =>
			tool.run("control.set-picture", { files: [fixture("notes.txt")] }),
		),
	).toBe("Press cannot open notes.txt. It is not a picture or is damaged.");
	expect(objectNames(tool)).toEqual(["Picture 1"]);
});

test("press.content-controls.repeat", async () => {
	const cast = new Cast(random("press.content-controls.repeat"));
	const [label, first, second] = [cast.next(), cast.next(), cast.next()];
	const tool = await newDocument();
	await type(tool, `${label} `);
	await insertControl(tool, "Plain Text");
	await type(tool, first);
	await place(tool, 1, 2);
	await insertControl(tool, "Repeating Section");
	expect(textsIn(tool)).toEqual([`${label} ${first}`]);
	await place(tool, 1, 2);
	await tool.run("control.add-section");
	expect(textsIn(tool)).toEqual([`${label} ${first}`, `${label} ${PROMPT}`]);
	await select(tool, rangeAt(tool, 2, PROMPT));
	await type(tool, second);
	expect(textsIn(tool)).toEqual([`${label} ${first}`, `${label} ${second}`]);
	await place(tool, 1, 2);
	await tool.run("control.delete-section");
	expect(textsIn(tool)).toEqual([`${label} ${second}`]);
	await place(tool, 1, 2);
	expect(tool.state().disabled).toContain("control.delete-section");
	await runDisabled(tool, "control.delete-section");
	expect(textsIn(tool)).toEqual([`${label} ${second}`]);
});

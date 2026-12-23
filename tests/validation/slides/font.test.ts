import { expect, test } from "vitest";
import { objectNamed, problemAfter, selectObjects } from "./support.ts";
import {
	boxOf,
	distinct,
	editAt,
	FONTS,
	openMade,
	runsOf,
	savedShape,
	selectText,
	stateRuns,
	wordsOf,
} from "./support-text.ts";

test("slides.font.styles", async () => {
	const { deck, tool } = await openMade("slides.font.styles");
	const title = deck.titles[0] ?? "";
	await selectText(tool, 1, "Title 1", [0, title.length]);
	await tool.run("text.bold");
	const bold = runsOf(await savedShape(tool, 1, "Title 1"));
	expect(bold.map((run) => run.text).join("")).toBe(title);
	expect(bold.map((run) => run.bold)).toEqual(bold.map(() => true));
	await tool.run("text.italic");
	await tool.run("text.underline");
	await tool.run("text.bold");
	const runs = runsOf(await savedShape(tool, 1, "Title 1"));
	expect(runs.map((run) => run.text).join("")).toBe(title);
	for (const run of runs) {
		expect(run.italic, `i of ${run.text}`).toBe(true);
		expect(run.underline, `u of ${run.text}`).toBe("sng");
		expect(run.bold, `b of ${run.text}`).toBe(false);
	}
	const { pressed } = tool.state();
	expect(pressed).toEqual(expect.arrayContaining(["Italic", "Underline"]));
	expect(pressed).not.toContain("Bold");
});

test("slides.font.grow-shrink", async () => {
	const { deck, tool } = await openMade("slides.font.grow-shrink");
	const title = deck.titles[0] ?? "";
	const sizes = () => distinct(stateRuns(objectNamed(tool, "Title 1", 1)).map((run) => run.size));
	await selectText(tool, 1, "Title 1", [0, title.length]);
	expect(sizes()).toEqual([60]);
	await tool.run("text.increase-size");
	expect(sizes()).toEqual([66]);
	await tool.run("text.decrease-size");
	expect(sizes()).toEqual([60]);
	await tool.run("text.decrease-size");
	expect(sizes()).toEqual([54]);
	const runs = runsOf(await savedShape(tool, 1, "Title 1"));
	expect(runs.map((run) => run.text).join("")).toBe(title);
	expect(runs.map((run) => run.properties.sz)).toEqual(runs.map(() => "5400"));
	expect(tool.state().fontBoxes.size).toBe(54);
});

test("slides.font.object", async () => {
	const { values, deck, tool } = await openMade("slides.font.object");
	const box = boxOf(deck);
	const font = values.pick(FONTS.filter((each) => each !== "Inter"));
	const size = values.int(10, 72);
	await selectObjects(tool, 3, box.name);
	await tool.run("text.font", { font });
	await tool.run("text.font-size", { size });
	const runs = runsOf(await savedShape(tool, 3, box.name));
	expect(runs.map((run) => run.text).join("")).toBe(box.text);
	for (const run of runs) {
		expect(run.font, `a:latin of ${run.text}`).toBe(font);
		expect(run.properties.sz, `sz of ${run.text}`).toBe(String(size * 100));
	}
	expect(tool.state().fontBoxes).toEqual({ font, size });
});

test("slides.font.partial", async () => {
	const { deck, tool } = await openMade("slides.font.partial");
	const [first, second] = wordsOf(deck.titles[0]);
	await selectText(tool, 1, "Title 1", [first.length + 1, first.length + 1 + second.length]);
	await tool.run("text.underline");
	await tool.run("text.font-colour");
	const runs = runsOf(await savedShape(tool, 1, "Title 1"));
	expect(runs.map((run) => run.text)).toEqual([`${first} `, second]);
	const [kept, changed] = runs;
	expect(kept?.underline ?? "none").toBe("none");
	expect(kept?.colour).toBeNull();
	expect(changed?.underline).toBe("sng");
	expect(changed?.colour).toMatchObject({ kind: "rgb", value: "FF0000" });
});

test("slides.font.word", async () => {
	const { values, deck, tool } = await openMade("slides.font.word");
	const [first, second] = wordsOf(deck.titles[0]);
	await editAt(tool, 1, "Title 1", first.length + 1 + values.int(1, second.length - 1));
	await tool.run("text.bold");
	const runs = stateRuns(objectNamed(tool, "Title 1", 1));
	const bold = runs.flatMap((run) => [...run.text].map(() => run.bold));
	expect(runs.map((run) => run.text).join("")).toBe(`${first} ${second}`);
	expect(bold).toEqual([...`${first} `].map(() => false).concat([...second].map(() => true)));
});

test("slides.font.limits", async () => {
	const { values, deck, tool } = await openMade("slides.font.limits");
	const box = boxOf(deck);
	const sizes = () => stateRuns(objectNamed(tool, box.name, 3)).map((run) => run.size);
	await selectObjects(tool, 3, box.name);
	const before = sizes();
	const size = values.int(4001, 9999);
	const problem = await problemAfter(tool, () => tool.run("text.font-size", { size }));
	expect(problem).toBe("The number must be between 1 and 4000.");
	expect(sizes()).toEqual(before);
	await tool.run("select.none");
	expect(tool.state().disabled).toEqual(
		expect.arrayContaining(["text.bold", "text.font", "text.font-size"]),
	);
	await tool.run("text.bold").catch(() => undefined);
	const runs = stateRuns(objectNamed(tool, box.name, 3));
	expect(runs.map((run) => run.bold)).toEqual(runs.map(() => false));
	expect(sizes()).toEqual(before);
});

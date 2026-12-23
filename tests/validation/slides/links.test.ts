import { expect, test } from "vitest";
import {
	objectNamed,
	problemAfter,
	savePptx,
	selectObjects,
	textOf,
	themeOf,
	word,
} from "./support.ts";
import {
	boxOf,
	inRun,
	linkOf,
	openMade,
	runsOf,
	runWith,
	selectText,
	shapeIn,
	shapeLink,
	stateRun,
	stateRuns,
	wordsOf,
} from "./support-text.ts";

test("slides.links.web", async () => {
	const { values, deck, tool } = await openMade("slides.links.web");
	const [first, second] = wordsOf(deck.titles[0]);
	const address = `https://example.com/${word(values).toLowerCase()}`;
	await selectText(tool, 1, "Title 1", [first.length + 1, first.length + 1 + second.length]);
	await tool.run("insert.link", { address });
	const pptx = await savePptx(tool);
	const title = shapeIn(pptx, 1, "Title 1");
	const link = linkOf(pptx, 1, inRun(runWith(title, second), "a:hlinkClick"));
	expect(link).toMatchObject({ external: true, target: address });
	expect(inRun(runWith(title, `${first} `), "a:hlinkClick")).toBeUndefined();
	const run = stateRun(objectNamed(tool, "Title 1", 1), second);
	expect(run.colour.hex).toBe(themeOf(tool, 1).colours.hyperlink);
	expect(run.underline).not.toBe("none");
});

test("slides.links.no-scheme", async () => {
	const { values, deck, tool } = await openMade("slides.links.no-scheme");
	const [first, second] = wordsOf(deck.titles[0]);
	const page = word(values).toLowerCase();
	const shown = word(values, [first, second]);
	await selectText(tool, 1, "Title 1", [first.length + 1, first.length + 1 + second.length]);
	await tool.run("insert.link", { address: `example.com/${page}`, text: shown });
	expect(textOf(objectNamed(tool, "Title 1", 1))).toBe(`${first} ${shown}`);
	const pptx = await savePptx(tool);
	const link = linkOf(pptx, 1, inRun(runWith(shapeIn(pptx, 1, "Title 1"), shown), "a:hlinkClick"));
	expect(link?.target).toBe(`http://example.com/${page}`);
});

test("slides.links.slide", async () => {
	const { values, deck, tool } = await openMade("slides.links.slide");
	const box = boxOf(deck);
	const target = values.int(1, 2);
	await selectObjects(tool, 3, box.name);
	await tool.run("insert.link", { slide: target });
	const pptx = await savePptx(tool);
	const link = shapeLink(shapeIn(pptx, 3, box.name), "click");
	expect(link?.attributes.action).toBe("ppaction://hlinksldjump");
	expect(linkOf(pptx, 3, link)?.target).toBe(pptx.slides[target - 1]?.path);
	await tool.run("show.from-current");
	await tool.run("show.click", { object: box.name });
	await tool.run("show.end");
	expect(tool.state().current).toBe(target);
});

test("slides.links.email", async () => {
	const { values, deck, tool } = await openMade("slides.links.email");
	const [first, second] = wordsOf(deck.titles[0]);
	const email = `${word(values).toLowerCase()}@example.com`;
	const subject = word(values);
	await selectText(tool, 1, "Title 1", [first.length + 1, first.length + 1 + second.length]);
	await tool.run("insert.link", { email, subject });
	const pptx = await savePptx(tool);
	const link = linkOf(pptx, 1, inRun(runWith(shapeIn(pptx, 1, "Title 1"), second), "a:hlinkClick"));
	expect(link?.target).toBe(`mailto:${email}?subject=${subject}`);
});

test("slides.links.edit-remove", async () => {
	const { values, deck, tool } = await openMade("slides.links.edit-remove");
	const title = deck.titles[0] ?? "";
	const [first, second] = wordsOf(title);
	const [before, after] = [word(values), word(values)].map((page) => page.toLowerCase());
	await selectText(tool, 1, "Title 1", [first.length + 1, first.length + 1 + second.length]);
	await tool.run("insert.link", { address: `https://example.com/${before}` });
	await tool.run("text.edit", {
		object: "Title 1",
		at: first.length + 1 + values.int(1, second.length - 1),
	});
	await tool.run("insert.link", { address: `https://example.org/${after}` });
	const edited = await savePptx(tool);
	const link = linkOf(
		edited,
		1,
		inRun(runWith(shapeIn(edited, 1, "Title 1"), second), "a:hlinkClick"),
	);
	expect(link?.target).toBe(`https://example.org/${after}`);
	await tool.run("edit.remove-link");
	const removed = runsOf(shapeIn(await savePptx(tool), 1, "Title 1"));
	expect(removed.map((run) => run.text).join("")).toBe(title);
	for (const run of removed) expect(inRun(run, "a:hlinkClick"), run.text).toBeUndefined();
	const object = objectNamed(tool, "Title 1", 1);
	expect(textOf(object)).toBe(title);
	for (const run of stateRuns(object)) {
		expect(run.colour.hex, run.text).not.toBe(themeOf(tool, 1).colours.hyperlink);
	}
});

test("slides.links.problem", async () => {
	const { values, deck, tool } = await openMade("slides.links.problem");
	const [first, second] = wordsOf(deck.titles[0]);
	await selectText(tool, 1, "Title 1", [first.length + 1, first.length + 1 + second.length]);
	const problem = await problemAfter(tool, () => tool.run("insert.link", { address: "" }));
	expect(problem).not.toBe("");
	await tool.run("select.none");
	await tool.run("select.none");
	expect(tool.state().selection.objects).toEqual([]);
	expect(tool.state().disabled).toContain("insert.link");
	const address = `https://example.com/${word(values).toLowerCase()}`;
	await tool.run("insert.link", { address }).catch(() => undefined);
	const runs = runsOf(shapeIn(await savePptx(tool), 1, "Title 1"));
	for (const run of runs) expect(inRun(run, "a:hlinkClick"), run.text).toBeUndefined();
});

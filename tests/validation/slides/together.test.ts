import { expect, test } from "vitest";
import type { SlidesState } from "../../../packages/tool-sdk/src/headless/index.ts";
import { share } from "../../harness/validation.ts";
import {
	currentSlide,
	expectNear,
	type MadeDeck,
	makeDeck,
	objectNamed,
	openFile,
	type Pptx,
	png,
	type random as Random,
	random,
	type Slides,
	savePptx,
	selectObjects,
	slideAt,
	slideNames,
	TOLERANCE,
	textOf,
	word,
} from "./support.ts";

// Two people in one presentation are two sessions of the tool. Each works on its own, and `meet`
// has both take in what the other did, as Openware does while they work at the same moment.

/** The first test starts a process for each of the two. */
const TIME = { timeout: 60_000 };

const TITLE = "Title 1";

async function together(values: ReturnType<typeof Random>) {
	const deck = makeDeck(values);
	const pair = await share<SlidesState>(await openFile(deck.file));
	return { deck, ...pair };
}

async function typeIn(tool: Slides, slide: number, at: number | "end", text: string) {
	await tool.run("slide.select", { slide });
	await tool.run("text.edit", { object: TITLE, at });
	await tool.run("text.type", { text });
}

/** Adds a slide after the current one, with a title. */
async function addSlide(tool: Slides, title: string): Promise<void> {
	await tool.run("slide.new");
	await tool.run("text.edit", { object: TITLE });
	await tool.run("text.type", { text: title });
}

function boxOf(deck: MadeDeck) {
	const [box] = deck.shapes;
	if (box === undefined) throw new Error("The deck has a shape");
	return box;
}

const titlesIn = (pptx: Pptx) =>
	pptx.slides.map(({ shapes }) => shapes.find(({ name }) => name === TITLE)?.text?.text ?? "");

test("slides.together.both", TIME, async () => {
	const values = random("slides.together.both");
	const { deck, one, other, meet } = await together(values);
	const [first, next] = [word(values, deck.titles), word(values, deck.titles)];
	await typeIn(one, 1, 0, `${first} `);
	await other.run("slide.select", { slide: 3 });
	await addSlide(other, next);
	await meet();
	const [start, ...rest] = deck.titles;
	const expected = [`${first} ${start}`, ...rest, next];
	for (const tool of [one, other]) {
		expect(slideNames(tool)).toEqual(expected);
		expect(titlesIn(await savePptx(tool))).toEqual(expected);
	}
});

test("slides.together.place", TIME, async () => {
	const { deck, one, other, meet } = await together(random("slides.together.place"));
	const { name } = boxOf(deck);
	await selectObjects(one, 3, name);
	await other.run("slide.select", { slide: 1 });
	await other.run("slide.delete");
	await meet();
	expect(slideNames(one)).toEqual(deck.titles.slice(1));
	expect(currentSlide(one).name).toBe(deck.titles[2]);
	expect(one.state().selection.objects).toEqual([name]);
});

test("slides.together.typing", TIME, async () => {
	const values = random("slides.together.typing");
	const { deck, one, other, meet } = await together(values);
	const mine = word(values, deck.titles);
	await one.run("slide.select", { slide: 2 });
	await one.run("text.edit", { object: TITLE, at: "end" });
	await typeIn(other, 2, 0, `${mine} `);
	await meet();
	await one.run("text.type", { text: "!" });
	await meet();
	for (const tool of [one, other])
		expect(textOf(objectNamed(tool, TITLE, 2))).toBe(`${mine} ${deck.titles[1]}!`);
});

test("slides.together.undo", TIME, async () => {
	const values = random("slides.together.undo");
	const { deck, one, other, meet } = await together(values);
	const box = boxOf(deck);
	const moved = { left: box.left + values.int(20, 60), top: box.top + values.int(20, 60) };
	const first = word(values, deck.titles);
	const expectBox = ({ left, top }: { left: number; top: number }, when: string) => {
		for (const tool of [one, other]) {
			const shown = objectNamed(tool, box.name, 3);
			expectNear(shown.left, left, TOLERANCE.length, `the left ${when}`);
			expectNear(shown.top, top, TOLERANCE.length, `the top ${when}`);
			expect(slideNames(tool)[0], when).toBe(`${first} ${deck.titles[0]}`);
		}
	};
	await selectObjects(one, 3, box.name);
	await one.run("object.position", { x: moved.left, y: moved.top });
	await meet();
	await typeIn(other, 1, 0, `${first} `);
	await meet();
	expectBox(moved, "after the move");
	expect(one.state().history.undo).toHaveLength(1);
	await one.run("edit.undo");
	await meet();
	expectBox(box, "after Ctrl+Z");
	await one.run("edit.redo");
	await meet();
	expectBox(moved, "after Ctrl+Y");
});

test("slides.together.new", TIME, async () => {
	const values = random("slides.together.new");
	const { deck, one, other, meet } = await together(values);
	const added = [one, other].map((tool, index) => ({
		tool,
		title: word(values, deck.titles),
		picture: { name: "photo.png", bytes: png(40 + 40 * index, 40, () => "#2563EB") },
		width: 30 + 30 * index,
	}));
	for (const { tool, title, picture } of added) {
		await tool.run("slide.select", { slide: 3 });
		await addSlide(tool, title);
		await tool.run("insert.pictures", { files: [picture] });
	}
	await meet();
	for (const tool of [one, other]) {
		expect(slideNames(tool).slice(0, 3)).toEqual(deck.titles);
		expect(slideNames(tool).slice(3).toSorted()).toEqual(
			added.map(({ title }) => title).toSorted(),
		);
		const again = await openFile({
			name: deck.file.name,
			bytes: (await tool.save({})).bytes,
		});
		for (const source of [tool, again])
			for (const { title, width } of added) {
				const slide = slideAt(source, slideNames(source).indexOf(title) + 1);
				const pictures = slide.objects.filter(({ kind }) => kind === "picture");
				expect(pictures, title).toHaveLength(1);
				for (const picture of pictures)
					expectNear(picture.width, width, TOLERANCE.length, `the picture of ${title}`);
			}
	}
});

test("slides.together.gone", TIME, async () => {
	const values = random("slides.together.gone");
	const { deck, one, other, meet } = await together(values);
	await one.run("slide.select", { slide: 3 });
	await one.run("text.edit", { object: boxOf(deck).name });
	await one.run("text.type", { text: word(values) });
	await meet();
	await other.run("slide.select", { slide: 3 });
	await other.run("slide.delete");
	await meet();
	expect(one.state().problem).toBeNull();
	expect(slideNames(one)).toEqual(deck.titles.slice(0, 2));
	expect([1, 2]).toContain(one.state().current);
	expect(one.state().selection.editing).toBeNull();
	const first = word(values, deck.titles);
	await typeIn(one, 1, 0, `${first} `);
	await meet();
	for (const tool of [one, other])
		expect(slideNames(tool)).toEqual([`${first} ${deck.titles[0]}`, deck.titles[1]]);
});

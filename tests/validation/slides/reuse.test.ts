import { expect, test } from "vitest";
import type { Random } from "../../harness/seed.ts";
import {
	HARBOR,
	makeDeck,
	numbers,
	objectNamed,
	openFile,
	openFixture,
	paragraphsOf,
	png,
	problemAfter,
	random,
	slideAt,
	slideNames,
	themeOf,
	word,
	writePptx,
} from "./support.ts";

/** Another presentation, like other.pptx: Title and Content slides in the Harbor theme, with titles drawn from `values`. */
function otherDeck(values: Random, taken: readonly string[] = []) {
	const words = [...taken];
	const drawn = () => {
		const made = word(values, words);
		words.push(made);
		return made;
	};
	const titles = numbers(1, values.int(2, 3)).map(() => `${drawn()} ${drawn().toLowerCase()}`);
	const bytes = writePptx({
		theme: HARBOR,
		slides: titles.map((title) => ({ layout: "Title and Content", text: [[title], []] })),
	});
	return { titles, file: { name: `${drawn().toLowerCase()}.pptx`, bytes } };
}

test("slides.reuse.insert", async () => {
	const values = random("slides.reuse.insert");
	const deck = makeDeck(values);
	const other = otherDeck(values, deck.titles);
	const picked = values.int(1, other.titles.length);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 1 });
	await tool.run("slide.reuse", { files: [other.file], slides: [picked] });
	expect(tool.state().slides).toHaveLength(4);
	expect(slideNames(tool)[1]).toBe(other.titles[picked - 1]);
	expect(slideAt(tool, 2).layout).toBe("Title and Content");
	expect(themeOf(tool, 2).name).toBe("Openware");
	expect(slideNames(tool)[2]).toBe(deck.titles[1]);
});

test("slides.reuse.keep-source", async () => {
	const values = random("slides.reuse.keep-source");
	const deck = makeDeck(values);
	const other = otherDeck(values, deck.titles);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 3 });
	await tool.run("slide.reuse", { files: [other.file], slides: [1], keepSource: true });
	expect(slideNames(tool)).toEqual([...deck.titles, other.titles[0]]);
	expect(themeOf(tool, 4).name).toBe("Harbor");
	expect(tool.state().presentation.masters.map((master) => master.theme.name)).toEqual([
		"Openware",
		"Harbor",
	]);
	for (const position of [1, 2, 3]) expect(themeOf(tool, position).name).toBe("Openware");
});

test("slides.reuse.all", async () => {
	const other = otherDeck(random("slides.reuse.all"));
	const tool = await openFixture("blank.pptx");
	await tool.run("slide.reuse", { files: [other.file] });
	expect(tool.state().slides).toHaveLength(1 + other.titles.length);
	expect(slideAt(tool, 1).layout).toBe("Blank");
	expect(slideAt(tool, 1).objects).toEqual([]);
	expect(slideNames(tool).slice(1)).toEqual(other.titles);
	for (const position of numbers(2, 1 + other.titles.length)) {
		expect(slideAt(tool, position).layout).toBe("Title and Content");
		expect(themeOf(tool, position).name).toBe("Openware");
	}
});

test("slides.reuse.outline", async () => {
	const values = random("slides.reuse.outline");
	const taken: string[] = [];
	const drawn = () => {
		const made = word(values, taken);
		taken.push(made);
		return made;
	};
	const outline = numbers(1, values.int(2, 3)).map(() => ({
		title: drawn(),
		points: numbers(1, values.int(1, 3)).map(drawn),
	}));
	const text = outline
		.map(({ title, points }) => [title, ...points.map((point) => `\t${point}`)].join("\n"))
		.join("\n");
	const file = {
		name: `${drawn().toLowerCase()}.txt`,
		bytes: new TextEncoder().encode(`${text}\n`),
	};
	const tool = await openFixture("blank.pptx");
	await tool.run("slide.from-outline", { files: [file] });
	expect(tool.state().slides).toHaveLength(1 + outline.length);
	expect(slideAt(tool, 1).layout).toBe("Blank");
	expect(slideAt(tool, 1).objects).toEqual([]);
	outline.forEach(({ title, points }, index) => {
		const position = index + 2;
		expect(slideAt(tool, position).layout).toBe("Title and Content");
		expect(paragraphsOf(objectNamed(tool, "Title 1", position))).toEqual([title]);
		const content = objectNamed(tool, "Content Placeholder 2", position);
		expect(paragraphsOf(content)).toEqual(points);
		expect(content.text?.paragraphs.map((paragraph) => paragraph.level)).toEqual(
			points.map(() => 1),
		);
	});
});

test("slides.reuse.invalid", async () => {
	const values = random("slides.reuse.invalid");
	const deck = makeDeck(values);
	const notes = {
		name: `${word(values, deck.titles).toLowerCase()}.txt`,
		bytes: new TextEncoder().encode(`${word(values)} ${word(values)}, not a presentation.\n`),
	};
	const picture = {
		name: `${word(values, deck.titles).toLowerCase()}.png`,
		bytes: png(values.int(20, 60), values.int(20, 60), () => "#FF0000"),
	};
	const tool = await openFile(deck.file);
	const reused = await problemAfter(tool, () => tool.run("slide.reuse", { files: [notes] }));
	expect(reused).toContain(notes.name);
	const outlined = await problemAfter(tool, () =>
		tool.run("slide.from-outline", { files: [picture] }),
	);
	expect(outlined).toContain(picture.name);
	expect(slideNames(tool)).toEqual(deck.titles);
});

import { expect } from "vitest";
import { createSession, type PressSessionState } from "../../tools/press/src/headless.ts";
import { type Request, tryRequests } from "./ask.ts";

const SNAKES = `# Snakes

Snakes are long reptiles without legs. They have lived on earth for more than one hundred million years. Most of them are harmless to people.

## Habitat

Snakes live on every continent but Antarctica. Some live in the sea, and a few in trees.

## Food

All snakes eat other animals. They swallow their food whole.

- Mice
- Eggs
- Frogs

## Danger

Some snakes have venom. The venom of a cobra can kill an elephant.

| Name | Length |
| --- | --- |
| Cobra | 4 m |
| Python | 7 m |

Leave a snake alone and it will leave you alone.`;

type State = PressSessionState;
type Paragraph = Extract<State["body"][number], { kind: "paragraph" }>;

const paragraphs = (state: State): Paragraph[] =>
	state.body.flatMap((block) => (block.kind === "paragraph" ? [block] : []));
const textOf = ({ runs }: Paragraph) => runs.map(({ text }) => text).join("");
const texts = (state: State) => paragraphs(state).map(textOf);
const all = (state: State) => texts(state).join("\n");
const withText = (state: State, words: string) => {
	const found = paragraphs(state).find((paragraph) => textOf(paragraph).includes(words));
	if (found === undefined) throw new Error(`No paragraph holds ${words}`);
	return found;
};
const headings = (state: State) =>
	paragraphs(state).filter(({ style }) => /^(Title|Heading)/.test(style));
const words = (text: string) => text.split(/\s+/).filter(Boolean).length;
/** Red and blue as anyone would name them, in whatever shade. */
const channels = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
const isRed = (hex: string) => {
	const [r = 0, g = 0, b = 0] = channels(hex);
	return r > 140 && g < 90 && b < 90;
};
const isBlue = (hex: string) => {
	const [r = 0, g = 0, b = 0] = channels(hex);
	return b > 110 && b > r + 30 && b > g;
};
const tables = (state: State) =>
	state.body.flatMap((block) => (block.kind === "table" ? [block] : []));

const opened = (session: Parameters<NonNullable<Request<State>["given"]>>[0], text: string) =>
	session.open([{ name: "text.md", bytes: new TextEncoder().encode(text) }]);

const snakes: NonNullable<Request<State>["given"]> = async (session) => {
	await opened(session, SNAKES);
	await session.run("text.place", { paragraph: 1, offset: 0 });
};

/** A request about the text on snakes. */
const about = (says: string, done: Request<State>["done"]): Request<State> => ({
	says,
	given: snakes,
	done,
});

tryRequests<State>({
	id: "press",
	name: "Press",
	start: createSession,
	requests: [
		{
			says: "I need a document with a title and a paragraph about snakes",
			done: ({ state }) => {
				expect(headings(state).length).toBeGreaterThan(0);
				expect(words(all(state))).toBeGreaterThan(30);
				expect(all(state)).toMatch(/snake/i);
			},
		},
		{
			says: "Write a one page letter complaining about a parcel that came two weeks late",
			done: ({ state }) => {
				expect(words(all(state))).toBeGreaterThan(90);
				expect(all(state)).toMatch(/parcel|package/i);
				expect(all(state)).not.toMatch(/\*\*|^#/m);
			},
		},
		about("Centre the title", ({ state }) => {
			expect(
				paragraphs(state)
					.map(({ align }) => align === "centre")
					.indexOf(true),
			).toBe(0);
			expect(paragraphs(state).filter(({ align }) => align === "centre")).toHaveLength(1);
		}),
		about("Make the first paragraph under Habitat italic", ({ state }) => {
			expect(withText(state, "every continent").runs.every(({ italic }) => italic)).toBe(true);
			expect(withText(state, "long reptiles").runs.some(({ italic }) => italic)).toBe(false);
		}),
		about("Make the word venom red everywhere", ({ state }) => {
			const runs = paragraphs(state).flatMap((paragraph) => paragraph.runs);
			const venom = runs.filter(({ text }) => /venom/i.test(text));
			expect(venom).toHaveLength(2);
			for (const { text, colour } of venom) {
				expect(text.trim().toLowerCase()).toBe("venom");
				expect(isRed(colour.hex), colour.hex).toBe(true);
			}
		}),
		about("Call them serpents instead of snakes throughout", ({ state }) => {
			expect(all(state)).not.toMatch(/snake/i);
			expect(all(state).match(/serpent/gi)?.length).toBeGreaterThan(5);
		}),
		about("Add a paragraph at the end about why snakes shed their skin", ({ state, before }) => {
			const added = texts(state).slice(texts(before).length).join(" ");
			expect(added).toMatch(/skin/i);
			expect(words(added)).toBeGreaterThan(15);
			expect(texts(state).slice(0, texts(before).length)).toEqual(texts(before));
		}),
		about("Turn the bullet list into a numbered list", ({ state }) => {
			const labels = ["Mice", "Eggs", "Frogs"].map((item) => withText(state, item).list?.label);
			expect(labels).toEqual(["1.", "2.", "3."]);
		}),
		about("Add the king cobra to the table, it is 5 m long", ({ state }) => {
			const [table] = tables(state);
			expect(table?.rows).toHaveLength(4);
			expect(JSON.stringify(table)).toMatch(/king cobra/i);
			expect(JSON.stringify(table)).toContain("5 m");
		}),
		about("Delete the section about food", ({ state }) => {
			expect(all(state)).not.toMatch(/Food|swallow|Mice|Frogs/);
			expect(all(state)).toContain("every continent");
			expect(all(state)).toContain("Danger");
		}),
		about("Put page numbers at the bottom", ({ state }) => {
			const footers = state.texts.filter(({ in: where }) => "footer" in where);
			expect(JSON.stringify(footers)).toMatch(/"text":"[^"]*1/);
		}),
		about("Double space the whole document", ({ state }) => {
			const plain = paragraphs(state).filter((each) => textOf(each) !== "");
			for (const { spacing } of plain) expect(spacing.line.value).toBeCloseTo(2, 1);
		}),
		about("Make all the headings blue", ({ state }) => {
			for (const heading of headings(state))
				for (const { colour } of heading.runs) expect(isBlue(colour.hex), colour.hex).toBe(true);
			expect(withText(state, "long reptiles").runs.some(({ colour }) => isBlue(colour.hex))).toBe(
				false,
			);
		}),
		about("Add a table of contents under the title", ({ state }) => {
			const all = texts(state);
			expect(all.filter((text) => /^Habitat/.test(text)).length).toBeGreaterThan(1);
			expect(all.findIndex((text) => /^Habitat/.test(text))).toBeLessThan(
				all.findIndex((text) => text.includes("long reptiles")),
			);
		}),
		about("Make the pages landscape", ({ state }) => {
			expect(state.pages[0]?.width).toBeGreaterThan(state.pages[0]?.height ?? 0);
		}),
		about("Make the normal text bigger", ({ state, before }) => {
			const size = (now: State) => withText(now, "long reptiles").runs[0]?.size ?? 0;
			expect(size(state)).toBeGreaterThan(size(before));
			expect(texts(state)).toEqual(texts(before));
		}),
		about("Start the Danger section on a new page", ({ state }) => {
			expect(state.pages.length).toBeGreaterThan(1);
			expect(state.pages[0]?.text).not.toContain("Danger");
			expect(state.pages.at(-1)?.text).toContain("Danger");
		}),
		about("Shorten the introduction to one sentence", ({ state }) => {
			const introduction = texts(state).filter((text) => text.trim() !== "")[1] ?? "";
			expect(introduction.match(/[.!?](\s|$)/g)).toHaveLength(1);
			expect(all(state)).toContain("every continent");
		}),
		about("Underline every mention of cobra in the text, not in the table", ({ state }) => {
			const runs = paragraphs(state).flatMap((paragraph) => paragraph.runs);
			const marked = runs
				.filter(({ underline }) => underline !== "none")
				.map(({ text }) => text.trim());
			expect(marked).toEqual(["cobra"]);
			expect(JSON.stringify(tables(state))).not.toMatch(/"underline":"single"/);
		}),
		about("Swap the Habitat and Food sections", ({ state }) => {
			const order = ["Food", "swallow", "Frogs", "Habitat", "every continent", "Danger"];
			const at = order.map((words) => texts(state).findIndex((text) => text.includes(words)));
			expect(at).toEqual([...at].sort((a, b) => a - b));
			expect(Math.min(...at)).toBeGreaterThan(0);
			expect(withText(state, "Habitat").style).toBe("Heading 2");
		}),
		about("Add a footnote after the word Antarctica saying it is too cold there", ({ state }) => {
			expect(state.footnotes).toHaveLength(1);
			expect(JSON.stringify(state.footnotes)).toMatch(/cold/i);
		}),
		about("What does this say about what snakes eat?", ({ state, before, answer }) => {
			expect(answer).toMatch(/animal|mice|whole/i);
			expect(texts(state)).toEqual(texts(before));
		}),
		{
			says: "Fix the spelling mistakes",
			given: async (session) => {
				await opened(
					session,
					"# Our trip\n\nWe went to the **beech** last sumer and the wether was lovely.\n\nThe childen swam evry day.",
				);
			},
			done: ({ state }) => {
				expect(all(state)).toMatch(/beach last summer and the weather was lovely/);
				expect(all(state)).toMatch(/The children swam every day/);
			},
		},
	],
});

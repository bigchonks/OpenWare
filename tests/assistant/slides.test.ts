import { expect } from "vitest";
import { createSession, type SlidesSessionState } from "../../tools/slides/src/headless.ts";
import { type Request, tryRequests } from "./ask.ts";

type State = SlidesSessionState;
type Slide = State["slides"][number];

const TALK = [
	["Quarterly review", "How we did"],
	["Sales", "Sales grew by a tenth\nNew shops did best"],
	["Costs", "Rent went up\nTravel went down"],
	["Plans", "Open two shops\nHire a designer"],
] as const;

const objectText = ({ text }: Slide["objects"][number]) =>
	text?.paragraphs.map(({ runs }) => runs.map((run) => run.text).join("")).join("\n") ?? "";
const slideText = (slide: Slide | undefined) => slide?.objects.map(objectText).join("\n") ?? "";
const titles = (state: State) =>
	state.slides.map((slide) => objectText(slide.objects[0] as Slide["objects"][number]));
const channels = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
const isRed = (hex: string) => {
	const [r = 0, g = 0, b = 0] = channels(hex);
	return r > 140 && g < 90 && b < 90;
};
const isBlue = (hex: string) => {
	const [r = 0, g = 0, b = 0] = channels(hex);
	return b > 110 && b > r + 30 && b > g;
};

const talk: NonNullable<Request<State>["given"]> = async (session) => {
	for (const [index, [title, body]] of TALK.entries()) {
		if (index > 0) await session.run("slide.new");
		const [first, second] = session.state().slides[index]?.objects ?? [];
		await session.run("text.edit", { object: first?.name });
		await session.run("text.type", { text: title });
		await session.run("text.edit", { object: second?.name });
		await session.run("text.type", { text: body });
	}
	await session.run("slide.select", { slide: 1 });
};
const about = (says: string, done: Request<State>["done"]): Request<State> => ({
	says,
	given: talk,
	done,
});

tryRequests<State>({
	id: "slides",
	name: "Slides",
	start: () => createSession(),
	requests: [
		{
			says: "Make a presentation about volcanoes with five slides",
			done: ({ state }) => {
				expect(state.slides).toHaveLength(5);
				for (const slide of state.slides) expect(slideText(slide).trim().length).toBeGreaterThan(8);
				expect(state.slides.map(slideText).join(" ")).toMatch(/volcano/i);
			},
		},
		about("Change the title of the presentation to Annual review", ({ state }) => {
			expect(titles(state)).toEqual(["Annual review", "Sales", "Costs", "Plans"]);
		}),
		about("Add a slide at the end with three reasons to visit Iceland", ({ state }) => {
			expect(state.slides).toHaveLength(5);
			expect(slideText(state.slides[4])).toMatch(/Iceland/);
			expect(slideText(state.slides[4]).split("\n").length).toBeGreaterThan(3);
		}),
		about("Delete the slide about costs", ({ state }) => {
			expect(titles(state)).toEqual(["Quarterly review", "Sales", "Plans"]);
		}),
		about("Move the last slide to right after the first", ({ state }) => {
			expect(titles(state)).toEqual(["Quarterly review", "Plans", "Sales", "Costs"]);
		}),
		about("Make all the slide titles red", ({ state }) => {
			for (const slide of state.slides)
				for (const { colour } of slide.objects[0]?.text?.paragraphs.flatMap(({ runs }) => runs) ??
					[])
					expect(isRed(colour.hex), colour.hex).toBe(true);
		}),
		about("Write speaker notes for every slide", ({ state }) => {
			for (const { notes } of state.slides) expect(notes.length).toBeGreaterThan(20);
		}),
		about("Put a blue circle in the top right corner of the first slide", ({ state }) => {
			const added = state.slides[0]?.objects.slice(2) ?? [];
			expect(added).toHaveLength(1);
			const [circle] = added;
			expect(circle?.width).toBeCloseTo(circle?.height ?? 0, 0);
			expect(circle?.left).toBeGreaterThan(480);
			expect((circle?.top ?? 999) + (circle?.height ?? 999)).toBeLessThan(270);
			expect(isBlue(circle?.fill.colour?.hex ?? "#000000")).toBe(true);
		}),
		about("Make the bullets on the sales slide a bit bigger and bold", ({ state, before }) => {
			const run = (now: State) => now.slides[1]?.objects[1]?.text?.paragraphs[0]?.runs[0];
			expect(run(state)?.size).toBeGreaterThan(run(before)?.size ?? 0);
			expect(run(state)?.bold).toBe(true);
			expect(titles(state)).toEqual(titles(before));
		}),
		about("Have every slide fade in", ({ state }) => {
			for (const { transition } of state.slides) expect(transition.name).toMatch(/fade/i);
		}),
		about("Number the slides", ({ state }) => {
			const numbered = state.slides.filter(({ objects }) =>
				objects.some(({ placeholder }) => placeholder === "sldNum"),
			);
			expect(numbered.length).toBeGreaterThan(2);
		}),
		about("Use the Night theme", ({ state }) => {
			expect(state.presentation.masters[0]?.theme.name).toBe("Night");
		}),
		about(
			"Add a slide with a table of the three biggest planets and how wide they are",
			({ state }) => {
				const tables = state.slides.flatMap(({ objects }) =>
					objects.filter(({ table }) => table !== null),
				);
				expect(tables).toHaveLength(1);
				expect(JSON.stringify(tables[0]?.table)).toMatch(/Jupiter[\s\S]*Saturn[\s\S]*Uranus/);
			},
		),
	],
});

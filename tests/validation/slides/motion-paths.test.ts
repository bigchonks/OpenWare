import { expect, test } from "vitest";
import { expectNear, openFile, random, savePptx, selectObjects, TOLERANCE } from "./support.ts";
import {
	drawn,
	effectOn,
	effectsOf,
	type MotionPath,
	madeDeck,
	motionPath,
	wait,
} from "./support-show.ts";

const LINES = { class: "path", effect: "Lines" } as const;

/** Expects a path to be a straight line along one axis, x or y, ending `sign` (1 or -1) of its start; returns its length in points. */
function expectStraight(path: MotionPath, axis: 0 | 1, sign: 1 | -1): number {
	const [start, ...rest] = path.points;
	const end = rest.at(-1);
	expect(start, "the path's first point").toBeDefined();
	expect(end, "the path's last point").toBeDefined();
	const across = axis === 0 ? 1 : 0;
	for (const point of path.points) {
		expectNear(point[across], start?.[across] ?? 0, TOLERANCE.length, "a point off the line");
	}
	const length = ((end?.[axis] ?? 0) - (start?.[axis] ?? 0)) * sign;
	expect(length, "how far the path runs").toBeGreaterThan(1);
	return length;
}

test("slides.motion-paths.lines", async () => {
	const { deck, box } = madeDeck(random("slides.motion-paths.lines"));
	const tool = await openFile(deck.file);
	await effectOn(tool, 3, box.name, LINES);
	expect(effectsOf(tool, 3)).toEqual([
		expect.objectContaining({
			object: box.name,
			class: "path",
			effect: "Lines",
			start: "On Click",
			duration: expect.closeTo(2, 3),
		}),
	]);
	const pptx = await savePptx(tool);
	const saved = pptx.slides[2]?.animations ?? [];
	expect(saved).toHaveLength(1);
	expect(saved[0]).toMatchObject({ shape: box.name, presetClass: "path", presetId: 42 });
	expectStraight(motionPath(saved[0], pptx.size), 1, 1);
});

test("slides.motion-paths.direction", async () => {
	const { deck, box } = madeDeck(random("slides.motion-paths.direction"));
	const tool = await openFile(deck.file);
	await effectOn(tool, 3, box.name, LINES);
	await tool.run("animation.effect-option", { option: "Right" });
	const right = await savePptx(tool);
	const rightward = right.slides[2]?.animations[0];
	expect(rightward?.presetId).toBe(63);
	const length = expectStraight(motionPath(rightward, right.size), 0, 1);
	await tool.run("animation.reverse-path");
	const left = await savePptx(tool);
	const leftward = expectStraight(motionPath(left.slides[2]?.animations[0], left.size), 0, -1);
	expectNear(leftward, length, TOLERANCE.length, "the reversed path's length");
});

test("slides.motion-paths.more", async () => {
	const { deck, box } = madeDeck(random("slides.motion-paths.more"));
	const tool = await openFile(deck.file);
	await effectOn(tool, 3, box.name, { class: "path", effect: "Heart" });
	expect(effectsOf(tool, 3)).toEqual([
		expect.objectContaining({ object: box.name, class: "path", effect: "Heart" }),
	]);
	const pptx = await savePptx(tool);
	const saved = pptx.slides[2]?.animations ?? [];
	expect(saved).toHaveLength(1);
	expect(saved[0]).toMatchObject({ shape: box.name, presetClass: "path", presetId: 9 });
	const path = motionPath(saved[0], pptx.size);
	const [start] = path.points;
	const end = path.points.at(-1);
	const returns =
		start !== undefined &&
		end !== undefined &&
		Math.hypot(end[0] - start[0], end[1] - start[1]) <= TOLERANCE.length;
	expect(path.closed || returns, "the Heart path closes or ends where it starts").toBe(true);
});

test("slides.motion-paths.custom", async () => {
	const values = random("slides.motion-paths.custom");
	const { deck, box } = madeDeck(values);
	const centre = [box.left + box.width / 2, box.top + box.height / 2] as const;
	const move = [values.pick([-1, 1]) * values.int(80, 300), values.int(-60, 60)] as const;
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("animation.custom-path", {
		points: [centre, [centre[0] + move[0], centre[1] + move[1]]],
	});
	const saved = (await savePptx(tool)).slides[2]?.animations ?? [];
	expect(saved.map(({ presetClass, presetId }) => ({ presetClass, presetId }))).toEqual([
		{ presetClass: "path", presetId: 0 },
	]);
	await tool.run("show.from-current");
	await tool.run("show.next");
	await wait(tool, 1);
	expectNear(drawn(tool, box.name).left, box.left + move[0] / 2, TOLERANCE.about, "left at 1 s");
	expectNear(drawn(tool, box.name).top, box.top + move[1] / 2, TOLERANCE.about, "top at 1 s");
	await wait(tool, 1);
	expectNear(drawn(tool, box.name).left, box.left + move[0], TOLERANCE.length, "left at 2 s");
	expectNear(drawn(tool, box.name).top, box.top + move[1], TOLERANCE.length, "top at 2 s");
});

import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

let session: Awaited<ReturnType<typeof createSession>>;

const NAMES = ["Rectangle 1", "Rectangle 2", "Rectangle 3"] as const;
const [ONE, TWO, THREE] = NAMES;

const run = (command: string) => session.run(`arrange.${command}`);
const select = (...objects: string[]) => session.run("object.select", { objects });
const isDisabled = (command: string) => session.state().disabled.includes(`arrange.${command}`);
const undoSteps = () => session.state().undo.length;

function sides(side: "left" | "top"): number[] {
	const { objects } = session.state();
	return NAMES.map((name) => {
		const at = objects.find((object) => object.name === name)?.[side] ?? Number.NaN;
		return Math.round(at * 100) / 100;
	});
}

beforeEach(async () => {
	session = await createSession();
	for (const x of [100, 150, 400]) {
		await session.run("shape.draw", {
			...{ shape: "Rectangle", x, y: x + 100 },
			...{ toX: x + 40, toY: x + 120 },
		});
	}
});

test("Several objects line up with each other, one alone with the margins", async () => {
	await select(ONE, TWO);
	await run("align-left");
	expect(sides("left")).toEqual([100, 100, 400]);
	await run("align-bottom");
	expect(sides("top")).toEqual([250, 250, 500]);
	await select(THREE);
	await run("align-top");
	await run("align-centre");
	expect(sides("top")).toEqual([250, 250, 72]);
	expect(sides("left")).toEqual([100, 100, 277.65]);
});

test("The choice of the page stays while other objects are selected", async () => {
	await run("align-to-page");
	await select(ONE);
	await run("align-right");
	await select(TWO, THREE);
	await run("align-middle");
	expect(sides("left")[0]).toBe(555.3);
	expect(sides("top").slice(1)).toEqual([410.95, 410.95]);
});

test("Objects are spaced evenly down the page", async () => {
	await select(...NAMES);
	await run("distribute-vertically");
	expect(sides("top")).toEqual([200, 350, 500]);
	await run("align-to-page");
	await run("distribute-vertically");
	expect(sides("top")).toEqual([0, 410.95, 821.9]);
});

test("A turned object lines up by the edges that are seen", async () => {
	await select(ONE);
	await session.run("arrange.rotate-right");
	await run("align-left");
	expect(sides("left")[0]).toBe(62);
	await run("align-centre");
	expect(sides("left")[0]).toBe(277.65);
});

test("Each command is a step of Undo named after it, and none where nothing changes", async () => {
	await select(ONE);
	await run("align-left");
	expect(session.state().undo[0]).toBe("Align Left");
	const steps = undoSteps();
	await run("align-left");
	await run("align-to-page");
	expect(undoSteps()).toBe(steps);
	await session.run("edit.undo");
	expect(sides("left")[0]).toBe(100);
});

test("Repeat lines up what is selected then", async () => {
	await select(ONE);
	await run("align-left");
	await select(TWO);
	await session.run("edit.repeat");
	expect(sides("left")).toEqual([72, 72, 400]);
});

test("The commands follow what is selected and what it lines up with", async () => {
	expect(isDisabled("align-left")).toBe(false);
	expect(isDisabled("align-selected")).toBe(true);
	expect(isDisabled("distribute-horizontally")).toBe(false);
	await select(ONE, TWO);
	expect(isDisabled("align-selected")).toBe(false);
	expect(isDisabled("distribute-horizontally")).toBe(true);
	await run("align-to-margin");
	expect(isDisabled("distribute-horizontally")).toBe(false);
	await session.run("text.place", { paragraph: 1, offset: 0 });
	expect(isDisabled("align-left")).toBe(true);
	expect(isDisabled("distribute-vertically")).toBe(true);
	expect(isDisabled("align-to-page")).toBe(false);
});

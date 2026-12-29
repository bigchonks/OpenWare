// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

let tool: ReturnType<typeof createSession>;

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
});

const objects = () => tool.state().slides[0]?.objects ?? [];
const drawn = () => objects().at(-1);

describe("the shape commands", () => {
	it("draws the chosen shape once, selected and with the next free name", async () => {
		await tool.run("shape.choose", { shape: "Oval" });
		await tool.run("shape.draw", { x: 100, y: 50, toX: 300, toY: 150 });
		expect(drawn()).toMatchObject({ name: "Oval 3", left: 100, top: 50, width: 200, height: 100 });
		expect(tool.state().selection).toMatchObject({ objects: ["Oval 3"] });
		await expect(tool.run("shape.draw", { x: 10, y: 10 })).rejects.toThrow();
		await tool.run("shape.draw", { shape: "Oval", x: 10, y: 10 });
		expect(drawn()?.name).toBe("Oval 4");
	});

	it("keeps what it drew in the file", async () => {
		await tool.run("shape.draw", { shape: "Line Arrow", x: 200, y: 200, toX: 100, toY: 120 });
		await tool.run("shape.draw", { shape: "Heart", x: 10, y: 10 });
		const before = objects();
		await tool.open([await tool.save()]);
		expect(objects()).toEqual(before);
	});

	it("grows a clicked text box with its text, and removes one left empty", async () => {
		await tool.run("shape.draw", { shape: "Text Box", x: 100, y: 100 });
		const before = drawn()?.width ?? 0;
		await tool.run("text.type", { text: "A text box as wide as what it says" });
		await tool.run("select.none");
		expect(drawn()?.width).toBeGreaterThan(before);
		const count = objects().length;
		await tool.run("shape.draw", { shape: "Text Box", x: 100, y: 200 });
		expect(objects()).toHaveLength(count + 1);
		await tool.run("select.none");
		expect(objects()).toHaveLength(count);
	});

	it("answers bad arguments with a problem and changes nothing", async () => {
		const { problem: _, ...before } = tool.state();
		const calls: [string, Record<string, unknown>][] = [
			["shape.choose", {}],
			["shape.choose", { shape: "Squircle" }],
			["shape.choose", { shape: 7 }],
			["shape.draw", { x: 10, y: 10 }],
			["shape.draw", { shape: "Squircle", x: 10, y: 10 }],
			["shape.draw", { shape: "Oval", x: 10 }],
			["shape.draw", { shape: "Oval", x: 1e12, y: 10 }],
			["shape.draw", { shape: "Oval", x: 10, y: Number.NaN }],
			["shape.draw", { shape: "Oval", x: 10, y: 10, toX: 50 }],
			["shape.draw", { shape: "Oval", x: 10, y: 10, toX: 50, toY: 50, shift: "yes" }],
		];
		for (const [command, args] of calls) {
			await expect(tool.run(command, args), JSON.stringify(args)).rejects.toThrow();
			const { problem, ...after } = tool.state();
			expect(problem, command).toBeTruthy();
			expect(after).toEqual(before);
		}
	});
});

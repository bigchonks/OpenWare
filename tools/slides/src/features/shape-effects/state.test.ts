// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { currentSlide } from "../../model/document.ts";
import type { EffectName } from "../../model/effect-galleries.ts";
import { EFFECT_KINDS, effectShown } from "./state.ts";

let tool: ReturnType<typeof createSession>;

const objects = () => currentSlide()?.objects ?? [];
const effects = () => objects().at(-1)?.effects;

function presetNames(name: EffectName): string[] {
	return EFFECT_KINDS[name].presets.flatMap(({ rows }) => rows.flat().map((each) => each.name));
}

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("shape.draw", { shape: "Oval", x: 100, y: 100 });
});

describe("shape effects", () => {
	it("shows every preset of the galleries as the one the shape has", async () => {
		for (const name of ["shadow", "reflection", "glow"] as const) {
			const { command, none } = EFFECT_KINDS[name];
			for (const preset of [...presetNames(name), none.name]) {
				await tool.run(command, { preset });
				expect(effectShown(name).preset).toBe(preset);
			}
		}
	});

	it("starts from the usual effect where a setting is given to a shape without one", async () => {
		await tool.run("shape.shadow", { blur: 12 });
		expect(effects()?.shadow).toMatchObject({ isInner: false, blur: 12, distance: 3, angle: 45 });
		await tool.run("shape.glow", { size: 9, colour: "Accent 3" });
		expect(effects()?.glow).toMatchObject({ radius: 9, colour: { theme: "Accent 3" } });
	});

	it("keeps how transparent an effect is when its colour changes", async () => {
		await tool.run("shape.shadow", { transparency: 25 });
		await tool.run("shape.shadow", { colour: "Red" });
		expect(effects()?.shadow?.colour).toMatchObject({ hex: "#FF0000", transparency: 25 });
	});

	it("keeps the effects in the file, and is one step to undo", async () => {
		await tool.run("shape.reflection", { preset: "Half Reflection: Touching" });
		await tool.run("shape.soft-edges", { size: 5 });
		const before = effects();
		expect(tool.state().history.undo[0]).toBe("Soft Edges");
		await tool.open([await tool.save()]);
		expect(effects()).toEqual(before);
	});

	it("gives a group effects of its own", async () => {
		await tool.run("shape.draw", { shape: "Rectangle", x: 300, y: 100 });
		const names = objects()
			.slice(-2)
			.map(({ name }) => name);
		await tool.run("object.select", { objects: names });
		await tool.run("arrange.group");
		await tool.run("shape.glow", { size: 6 });
		expect(objects().at(-1)).toMatchObject({ kind: "group", effects: { glow: { radius: 6 } } });
	});

	it("answers settings that no effect has with a problem and changes nothing", async () => {
		const before = tool.state().slides;
		const calls = [
			["shape.shadow", {}],
			["shape.shadow", { preset: "Offset" }],
			["shape.shadow", { angle: 360 }],
			["shape.shadow", { colour: "Nothing" }],
			["shape.reflection", { size: 101 }],
			["shape.glow", { size: -1 }],
			["shape.soft-edges", { size: "wide" }],
			["shape.soft-edges", {}],
		] as const;
		for (const [command, args] of calls) {
			await expect(tool.run(command, args)).rejects.toThrow();
			expect(tool.state().problem).toBeTruthy();
			expect(tool.state().slides).toEqual(before);
		}
	});
});

import { expect, test } from "vitest";
import { objectNamed, random } from "./support.ts";
import {
	artisticEffects,
	effectValue,
	expectSize,
	openPicture,
	savePicture,
} from "./support-media.ts";

test("press.artistic-effects.blur", async () => {
	const { tool, picture } = await openPicture(random("press.artistic-effects.blur"));
	await tool.run("picture.artistic-effect", { effect: "Blur" });
	expect(artisticEffects((await savePicture(tool)).object)).toEqual(["a14:artisticBlur"]);
	expectSize(objectNamed(tool, "Picture 1"), picture.frame);
});

test("press.artistic-effects.replace", async () => {
	const { tool } = await openPicture(random("press.artistic-effects.replace"));
	await tool.run("picture.artistic-effect", { effect: "Pencil Sketch" });
	await tool.run("picture.artistic-effect", { effect: "Glass" });
	expect(artisticEffects((await savePicture(tool)).object)).toEqual(["a14:artisticGlass"]);
});

test("press.artistic-effects.options", async () => {
	const values = random("press.artistic-effects.options");
	const [transparency, scaling] = [values.int(1, 99), values.int(1, 99)];
	const { tool } = await openPicture(values);
	await tool.run("picture.artistic-effect", {
		effect: "Glass",
		transparency,
		settings: { Scaling: scaling },
	});
	const { object } = await savePicture(tool);
	expect(effectValue(object, "a14:artisticGlass", "trans")).toBe(transparency * 1000);
	expect(effectValue(object, "a14:artisticGlass", "scaling")).toBe(scaling);
});

test("press.artistic-effects.none", async () => {
	const values = random("press.artistic-effects.none");
	const brightness = values.pick([-40, -20, 20, 40]);
	const { tool } = await openPicture(values);
	await tool.run("picture.corrections", { brightness });
	await tool.run("picture.artistic-effect", { effect: "Blur" });
	await tool.run("picture.artistic-effect", { effect: "None" });
	const { object } = await savePicture(tool);
	expect(artisticEffects(object)).toEqual([]);
	expect(effectValue(object, "a14:brightnessContrast", "bright")).toBe(brightness * 1000);
});

import { expect, test } from "vitest";
import {
	type DocxObject,
	dialogSettings,
	expectSettings,
	find,
	numberAt,
	objectNamed,
	problemAfter,
	random,
} from "./support.ts";
import {
	blipOf,
	effectValue,
	expectSize,
	imageEffects,
	openPicture,
	pictureOf,
	savePicture,
} from "./support-media.ts";

/** The recolours an a:blip can hold. */
const RECOLOURS = ["a:grayscl", "a:biLevel", "a:lum", "a:duotone"];

const recolours = (object: DocxObject) =>
	blipOf(object).children.filter((child) => RECOLOURS.includes(child.name));

/** The opacity a saved picture keeps, in thousandths of a percent, or undefined without an a:alphaModFix. */
const opacity = (object: DocxObject) => numberAt(find(blipOf(object), "a:alphaModFix"), "amt");

test("press.picture-adjust.corrections", async () => {
	const values = random("press.picture-adjust.corrections");
	const [brightness, contrast] = [values.pick([-40, -20, 20, 40]), values.pick([-40, -20, 20, 40])];
	const sharpness = values.pick([-50, -25, 25, 50]);
	const wrong = values.pick([-1, 1]) * values.int(101, 200);
	const { tool } = await openPicture(values);
	await tool.run("picture.corrections", { brightness, contrast });
	await tool.run("picture.corrections", { sharpness });
	const problem = await problemAfter(tool, () =>
		tool.run("picture.corrections", { brightness: wrong }),
	);
	expect(problem).toBe("Brightness must be between -100 and 100.");
	const { object } = await savePicture(tool);
	expect(effectValue(object, "a14:brightnessContrast", "bright")).toBe(brightness * 1000);
	expect(effectValue(object, "a14:brightnessContrast", "contrast")).toBe(contrast * 1000);
	expect(effectValue(object, "a14:sharpenSoften", "amount")).toBe(sharpness * 1000);
});

test("press.picture-adjust.colour", async () => {
	const values = random("press.picture-adjust.colour");
	const saturation = values.pick([0, 33, 66, 200, 300, 400]);
	const temperature = values.pick([4700, 5300, 5900, 7200, 8800, 11200]);
	const transparency = values.pick([15, 30, 50, 65, 80, 95]);
	const { tool, picture } = await openPicture(values);
	await tool.run("picture.colour", { saturation });
	await tool.run("picture.colour", { temperature });
	await tool.run("picture.transparency", { transparency });
	const { object } = await savePicture(tool);
	expect(effectValue(object, "a14:saturation", "sat")).toBe(saturation * 1000);
	expect(effectValue(object, "a14:colorTemperature", "colorTemp")).toBe(temperature);
	expect(opacity(object), "a:alphaModFix amt").toBe((100 - transparency) * 1000);
	expectSize(objectNamed(tool, "Picture 1"), picture.frame);
});

test("press.picture-adjust.recolour", async () => {
	const values = random("press.picture-adjust.recolour");
	const threshold = values.pick([25, 50, 75]);
	const steps = values.shuffle([
		{ recolour: "Greyscale", element: "a:grayscl", attributes: {} },
		{
			recolour: `Black and White: ${threshold}%`,
			element: "a:biLevel",
			attributes: { thresh: String(threshold * 1000) },
		},
		{ recolour: "Washout", element: "a:lum", attributes: { bright: "70000", contrast: "-70000" } },
	]);
	const { tool } = await openPicture(values);
	for (const { recolour, element, attributes } of steps) {
		await tool.run("picture.recolour", { recolour });
		const held = recolours((await savePicture(tool)).object);
		expect(
			held.map((child) => child.name),
			`the recolours saved after ${recolour}`,
		).toEqual([element]);
		expect(held[0]?.attributes).toMatchObject(attributes);
	}
});

test("press.picture-adjust.transparent-colour", async () => {
	const values = random("press.picture-adjust.transparent-colour");
	const { tool, picture } = await openPicture(values);
	const left = values.pick([true, false]);
	const x = picture.frame.width * (left ? values.float(0.05, 0.45) : values.float(0.55, 0.95));
	const y = picture.frame.height * values.float(0.1, 0.9);
	await tool.run("picture.set-transparent-colour", { x, y });
	const clicked = (left ? picture.left : picture.right).slice(1);
	const change = find(blipOf((await savePicture(tool)).object), "a:clrChange");
	const [from, to] = ["a:clrFrom", "a:clrTo"].map((name) => find(change, `${name}/a:srgbClr`));
	expect(from?.attributes.val?.toUpperCase(), "a:clrFrom").toBe(clicked);
	expect(to?.attributes.val?.toUpperCase(), "a:clrTo").toBe(clicked);
	expect(numberAt(find(to, "a:alpha"), "val"), "a:clrTo's alpha").toBe(0);
});

test("press.picture-adjust.reset", async () => {
	const values = random("press.picture-adjust.reset");
	const { tool, picture } = await openPicture(values);
	await tool.run("picture.corrections", { brightness: values.pick([-40, -20, 20, 40]) });
	await tool.run("picture.colour", { saturation: values.pick([0, 33, 66, 200, 300, 400]) });
	await tool.run("picture.recolour", { recolour: "Washout" });
	await tool.run("picture.transparency", { transparency: values.pick([15, 30, 50, 65, 80]) });
	await tool.run("picture.reset");
	expect(pictureOf(tool)).toMatchObject({ brightness: 0, saturation: 100, transparency: 0 });
	expectSize(objectNamed(tool, "Picture 1"), picture.frame);
	const { object } = await savePicture(tool);
	expect(imageEffects(object), "a14:imgEffect").toEqual([]);
	expect(recolours(object), "the recolours").toEqual([]);
	expect(find(blipOf(object), "a:alphaModFix"), "a:alphaModFix").toBeUndefined();
});

test("press.picture-adjust.settings", async () => {
	const { tool } = await openPicture(random("press.picture-adjust.settings"));
	await expectSettings(tool, "press.picture-adjust");
	expect(await dialogSettings(tool, "picture.colour")).toMatchObject({
		saturation: 100,
		temperature: 6500,
	});
});

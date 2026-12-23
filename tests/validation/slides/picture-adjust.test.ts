import { expect, test } from "vitest";
import type { SlideObject } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	descendants,
	expectFrame,
	find,
	numberAt,
	objectNamed,
	openFixture,
	problemAfter,
	random,
	savePptx,
	type XmlElement,
} from "./support.ts";
import { blipOf, imageEffects, makePicture, pictureOf, savedPicture } from "./support-media.ts";

/** What the Format Picture pane's Picture tab reads for a new picture. */
const NEW_PICTURE = {
	sharpness: 0,
	brightness: 0,
	contrast: 0,
	saturation: 100,
	temperature: 6500,
	transparency: 0,
};

/** The recolours a:blip can hold: Greyscale, Black and White, Washout, and the duotone variations. */
const RECOLOURS = ["a:grayscl", "a:biLevel", "a:lum", "a:duotone"];

/** What the pane's Picture tab reads for a picture. */
function paneOf(object: SlideObject): typeof NEW_PICTURE {
	const { sharpness, brightness, contrast, saturation, temperature, transparency } =
		pictureOf(object);
	return { sharpness, brightness, contrast, saturation, temperature, transparency };
}

/** A saved effect's attribute as a number, 0 when the effect leaves it out, such as a14:brightnessContrast's bright. */
function attribute(effects: readonly XmlElement[], name: string, key: string): number | undefined {
	const found = effects.find((effect) => effect.name === name);
	return found === undefined ? undefined : Number(found.attributes[key] ?? 0);
}

test("slides.picture-adjust.pane", async () => {
	const values = random("slides.picture-adjust.pane");
	const picture = makePicture(values);
	const transparency = values.pick([15, 30, 50, 65, 80, 95]);
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [picture.file] });
	await tool.run("picture.format-pane", { on: true });
	expect(paneOf(objectNamed(tool, "Picture 1", 1))).toEqual(NEW_PICTURE);
	await tool.run("picture.transparency", { transparency });
	expect(paneOf(objectNamed(tool, "Picture 1", 1)).transparency).toBe(transparency);
	const { shape } = savedPicture(await savePptx(tool), "Picture 1");
	// a:alphaModFix's amt is the opacity left: 100 % less the transparency.
	const amount = numberAt(find(blipOf(shape), "a:alphaModFix"), "amt");
	expect(amount, "a:alphaModFix amt").toBe((100 - transparency) * 1000);
});

test("slides.picture-adjust.corrections", async () => {
	const values = random("slides.picture-adjust.corrections");
	const picture = makePicture(values);
	const [brightness, contrast] = [values.pick([-40, -20, 20, 40]), values.pick([-40, -20, 20, 40])];
	const sharpness = values.pick([-50, -25, 25, 50]);
	const wrong = values.pick([-1, 1]) * values.int(101, 200);
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [picture.file] });
	await tool.run("picture.corrections", { brightness, contrast });
	await tool.run("picture.corrections", { sharpness });
	await tool.run("picture.format-pane", { on: true });
	const problem = await problemAfter(tool, () =>
		tool.run("picture.corrections", { brightness: wrong }),
	);
	expect(problem, `Brightness ${wrong} is a problem`).not.toBe("");
	expect(paneOf(objectNamed(tool, "Picture 1", 1)).brightness).toBe(brightness);
	const effects = imageEffects(savedPicture(await savePptx(tool), "Picture 1").shape);
	expect(attribute(effects, "a14:brightnessContrast", "bright")).toBe(brightness * 1000);
	expect(attribute(effects, "a14:brightnessContrast", "contrast")).toBe(contrast * 1000);
	expect(attribute(effects, "a14:sharpenSoften", "amount")).toBe(sharpness * 1000);
});

test("slides.picture-adjust.colour", async () => {
	const values = random("slides.picture-adjust.colour");
	const picture = makePicture(values);
	const saturation = values.pick([0, 33, 66, 200, 300, 400]);
	const temperature = values.pick([4700, 5300, 5900, 7200, 7800, 8800, 10000, 11200]);
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [picture.file] });
	await tool.run("picture.colour", { saturation });
	await tool.run("picture.colour", { temperature });
	const pane = paneOf(objectNamed(tool, "Picture 1", 1));
	expect([pane.saturation, pane.temperature]).toEqual([saturation, temperature]);
	const effects = imageEffects(savedPicture(await savePptx(tool), "Picture 1").shape);
	expect(attribute(effects, "a14:saturation", "sat")).toBe(saturation * 1000);
	expect(attribute(effects, "a14:colorTemperature", "colorTemp")).toBe(temperature);
});

test("slides.picture-adjust.recolour", async () => {
	const values = random("slides.picture-adjust.recolour");
	const picture = makePicture(values);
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
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [picture.file] });
	for (const { recolour, element, attributes } of steps) {
		await tool.run("picture.recolour", { recolour });
		const blip = blipOf(savedPicture(await savePptx(tool), "Picture 1").shape);
		const held = blip.children.filter((child) => RECOLOURS.includes(child.name));
		expect(
			held.map((child) => child.name),
			`the recolours saved after ${recolour}`,
		).toEqual([element]);
		expect(held[0]?.attributes).toMatchObject(attributes);
	}
});

test("slides.picture-adjust.transparent-colour", async () => {
	const values = random("slides.picture-adjust.transparent-colour");
	const picture = makePicture(values);
	const { frame } = picture;
	const left = values.pick([true, false]);
	const across = left ? values.float(0.05, 0.45) : values.float(0.55, 0.95);
	const x = frame.left + across * frame.width;
	const y = frame.top + values.float(0.1, 0.9) * frame.height;
	const clicked = (left ? picture.left : picture.right).slice(1);
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [picture.file] });
	await tool.run("picture.set-transparent-colour", { x, y });
	const blip = blipOf(savedPicture(await savePptx(tool), "Picture 1").shape);
	const change = find(blip, "a:clrChange");
	expect(change, "a:clrChange").toBeDefined();
	expect(find(change, "a:clrFrom/a:srgbClr")?.attributes.val?.toUpperCase()).toBe(clicked);
	const to = find(change, "a:clrTo/a:srgbClr");
	expect(to?.attributes.val?.toUpperCase()).toBe(clicked);
	expect(numberAt(find(to, "a:alpha"), "val"), "a:clrTo's alpha").toBe(0);
});

test("slides.picture-adjust.reset", async () => {
	const values = random("slides.picture-adjust.reset");
	const picture = makePicture(values);
	const brightness = values.pick([-40, -20, 20, 40]);
	const saturation = values.pick([0, 33, 66, 200, 300, 400]);
	const transparency = values.pick([15, 30, 50, 65, 80, 95]);
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [picture.file] });
	await tool.run("picture.corrections", { brightness });
	await tool.run("picture.colour", { saturation });
	await tool.run("picture.recolour", { recolour: "Washout" });
	await tool.run("picture.transparency", { transparency });
	await tool.run("picture.reset");
	const object = objectNamed(tool, "Picture 1", 1);
	expect(paneOf(object)).toEqual(NEW_PICTURE);
	expectFrame(object, picture.frame);
	const blip = blipOf(savedPicture(await savePptx(tool), "Picture 1").shape);
	expect(descendants(blip, "a14:imgEffect"), "a14:imgEffect").toEqual([]);
	expect(blip.children.map((child) => child.name)).not.toContain("a:alphaModFix");
	expect(blip.children.filter((child) => RECOLOURS.includes(child.name))).toEqual([]);
});

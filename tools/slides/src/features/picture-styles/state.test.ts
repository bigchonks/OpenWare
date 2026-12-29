// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { depthView } from "../../model/depth.ts";
import { selectedPictures } from "../../model/object-selection.ts";
import { PICTURE_STYLES } from "../../model/picture-styles.ts";
import { propertiesOf } from "../../model/read-transform.ts";
import { childElements, findChild } from "../../model/xml.ts";
import { borderArguments, pictureEffectShown, stylePreview } from "./state.ts";

let tool: ReturnType<typeof createSession>;

const picture = () => {
	const [object] = selectedPictures();
	if (object === undefined) throw new Error("No picture is selected");
	return object;
};
const properties = () => propertiesOf(picture().source);

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	const svg = '<svg width="200" height="100"/>';
	// In the realm of the tests, which jsdom's encoder is not.
	const bytes = new Uint8Array(new TextEncoder().encode(svg));
	await tool.run("insert.pictures", { files: [{ name: "logo.svg", bytes }] });
});

describe("picture.style", () => {
	it("gives a picture each style of the gallery as its preview shows it", async () => {
		const styles = PICTURE_STYLES.flat();
		expect(styles).toHaveLength(24);
		for (const style of styles) {
			const { geometry, line, effects } = stylePreview(style) ?? picture();
			await tool.run("picture.style", { style: style.name });
			expect(picture()).toMatchObject({ geometry, line, effects });
		}
	});

	it("leaves nothing of the last style, and is one step to undo", async () => {
		await tool.run("picture.style", { style: "Bevelled Oval" });
		await tool.run("picture.style", { style: "Perspective Left" });
		expect(findChild(properties(), "a:sp3d")).toBeUndefined();
		expect(depthView(picture().source)).toMatchObject({ x: 20, fieldOfView: 45 });
		await tool.run("picture.style", { style: "Rounded" });
		expect(findChild(properties(), "a:scene3d")).toBeUndefined();
		expect(tool.state().history.undo[0]).toBe("Picture Styles");
		await tool.run("edit.undo");
		expect(picture().geometry.preset).toBe("rect");
	});
});

describe("picture.border", () => {
	it("gives a picture without a border one in Text 1", async () => {
		await tool.run("picture.border", { dash: "Round Dot" });
		expect(picture().line).toMatchObject({
			kind: "solid",
			dash: "sysDot",
			cap: "rnd",
			colour: { theme: "Text 1" },
		});
	});

	it("keeps the colour where a call names none", async () => {
		await tool.run("picture.border", { colour: "Accent 3" });
		await tool.run("picture.border", borderArguments({ width: 4.5 }));
		await tool.run("picture.border", borderArguments({ sketch: "freehand" }));
		expect(picture().line).toMatchObject({ width: 4.5, colour: { theme: "Accent 3" } });
		expect(picture().line.sketch).toBe("lineSketchFreehand");
	});

	it("changes nothing for a border that no picture can have", async () => {
		const before = properties();
		for (const args of [{}, { weight: 1e9 }, { dash: "dash" }, { sketched: 1 }, { colour: "" }]) {
			await expect(tool.run("picture.border", args)).rejects.toThrow();
		}
		expect(properties()).toBe(before);
	});
});

describe("picture.effects", () => {
	it("shows the effects of each kind that a picture has", async () => {
		const effects = {
			Preset: "Preset 11",
			Shadow: "Offset: Bottom Right",
			Bevel: "Art Deco",
			"3-D Rotation": "Perspective: Relaxed",
			"Soft Edges": "2.5 pt",
		} as const;
		for (const name of Object.keys(effects) as (keyof typeof effects)[]) {
			await tool.run("picture.effects", { effect: name, preset: effects[name] });
			expect(pictureEffectShown(name)).toBe(effects[name]);
		}
	});

	it("takes the rotation away and keeps the bevel, then leaves nothing", async () => {
		await tool.run("picture.effects", { effect: "Bevel", preset: "Slope" });
		await tool.run("picture.effects", { effect: "3-D Rotation", preset: "Isometric: Top Up" });
		await tool.run("picture.effects", { effect: "3-D Rotation", preset: "No Rotation" });
		expect(pictureEffectShown("3-D Rotation")).toBe("No Rotation");
		expect(pictureEffectShown("Bevel")).toBe("Slope");
		await tool.run("picture.effects", { effect: "Bevel", preset: "No Bevel" });
		const names = childElements(properties()).map(({ name }) => name);
		expect(names).toEqual(["a:xfrm", "a:prstGeom"]);
	});
});

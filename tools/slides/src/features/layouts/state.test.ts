// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

let tool: ReturnType<typeof createSession>;

const objects = (slide = 1) => tool.state().slides[slide - 1]?.objects ?? [];
const names = (slide = 1) => objects(slide).map((object) => object.name);
const runsOf = (name: string) =>
	objects()
		.find((object) => object.name === name)
		?.text?.paragraphs.flatMap(({ runs }) => runs) ?? [];
const frameOf = (name: string) => {
	const { left, top, width, height } = objects().find((object) => object.name === name) ?? {};
	return { left, top, width, height };
};

async function type(object: string, text: string): Promise<void> {
	await tool.run("text.edit", { object });
	await tool.run("text.type", { text });
}

const setLayout = (layout: unknown) => tool.run("slide.layout", { layout });

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
});

describe("slide.layout", () => {
	it("makes empty placeholders the new layout's own", async () => {
		await setLayout("Comparison");
		expect(names()).toEqual([
			"Title 1",
			"Text Placeholder 2",
			"Content Placeholder 3",
			"Text Placeholder 4",
			"Content Placeholder 5",
		]);
		await setLayout("Title and Vertical Text");
		expect(names()).toEqual(["Title 1", "Vertical Text Placeholder 2"]);
	});

	it("leaves text that finds no place looking as it did, and moves it into a later one", async () => {
		await type("Subtitle 2", "Openware");
		const [frame, [run]] = [frameOf("Subtitle 2"), runsOf("Subtitle 2")];
		await setLayout("Blank");
		expect(names()).toEqual(["Subtitle 2"]);
		expect(frameOf("Subtitle 2")).toEqual(frame);
		expect(runsOf("Subtitle 2")).toEqual([run]);

		await setLayout("Title and Content");
		expect(names()).toEqual(["Title 1", "Subtitle 2"]);
		expect(frameOf("Subtitle 2").width).toBeCloseTo(828, 1);
		expect(runsOf("Subtitle 2")[0]?.size).toBe(28);
		await tool.open([await tool.save()]);
		expect(names()).toEqual(["Title 1", "Subtitle 2"]);
	});

	it("puts the places of a layout given again back in order", async () => {
		await setLayout("Two Content");
		await type("Content Placeholder 3", "Right");
		const frame = frameOf("Content Placeholder 3");
		await tool.run("object.nudge", { direction: "left" });
		await setLayout("Two Content");
		expect(names()).toEqual(["Title 1", "Content Placeholder 2", "Content Placeholder 3"]);
		expect(frameOf("Content Placeholder 3")).toEqual(frame);
	});

	it("selects nothing once a selected placeholder is gone", async () => {
		await tool.run("object.select", { objects: ["Subtitle 2"] });
		await setLayout("Title Only");
		expect(tool.state().selection.objects).toEqual([]);
	});

	it("answers bad arguments with a problem and changes nothing", async () => {
		const before = tool.state().slides;
		for (const layout of [undefined, 3, null, "", "Nowhere"]) {
			await expect(setLayout(layout)).rejects.toThrow();
			expect(tool.state().slides).toEqual(before);
		}
		expect(tool.state().problem).toBe("There is no layout named Nowhere.");
	});
});

describe("slide.reset", () => {
	it("takes the formatting off text and keeps its characters and levels", async () => {
		await setLayout("Title and Content");
		await type("Content Placeholder 2", "Plans\nMore");
		await tool.run("paragraph.increase-level");
		const usual = runsOf("Content Placeholder 2");
		await tool.run("object.select", { objects: ["Content Placeholder 2"] });
		await tool.run("text.bold");
		await tool.run("text.font-colour", { colour: "#00FF00" });
		await tool.run("shape.fill", { colour: "#FF0000" });
		expect(runsOf("Content Placeholder 2")).not.toEqual(usual);
		await tool.run("slide.reset");
		expect(runsOf("Content Placeholder 2")).toEqual(usual);
		expect(objects()[1]?.fill.kind).toBe("none");
		expect(objects()[1]?.text?.paragraphs.map(({ level }) => level)).toEqual([1, 2]);
	});

	it("brings deleted placeholders back behind other objects, on every selected slide", async () => {
		await tool.run("slide.new", { layout: "Two Content" });
		for (const slide of [1, 2]) {
			await tool.run("slide.select", { slide });
			await tool.run("object.select", { objects: ["Title 1"] });
			await tool.run("edit.delete");
		}
		await tool.run("slide.select", { slide: 1, mode: "toggle" });
		await tool.run("slide.reset");
		expect(names(1)).toEqual(["Title 1", "Subtitle 2"]);
		expect(names(2)).toEqual(["Title 1", "Content Placeholder 2", "Content Placeholder 3"]);
	});

	it("is disabled without slides", async () => {
		await tool.run("slide.delete");
		expect(tool.state().disabled).toEqual(expect.arrayContaining(["slide.layout", "slide.reset"]));
	});
});

// @vitest-environment node
import { strFromU8, unzipSync } from "fflate";
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

let tool: ReturnType<typeof createSession>;

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
});

async function draw(shape: string): Promise<void> {
	await tool.run("shape.draw", { shape, x: 100, y: 100, toX: 300, toY: 200 });
}

/** The a:ln of the first slide's last shape, as the file holds it. */
async function savedLine(): Promise<string> {
	const file = await tool.save();
	const slide = unzipSync(file.bytes)["ppt/slides/slide1.xml"] ?? new Uint8Array();
	return (
		strFromU8(slide)
			.match(/<a:ln[ >].*?<\/a:ln>|<a:ln[^>]*\/>/g)
			?.at(-1) ?? ""
	);
}

const lines = () => (tool.state().slides[0]?.objects ?? []).map((object) => object.line);
const settings = () => tool.run("dialog.settings", { command: "shape.line" });

describe("the outline commands", () => {
	it("gives an object without an outline one 0.75 pt wide, and takes it away again", async () => {
		await tool.run("object.select", { objects: ["Title 1"] });
		await tool.run("shape.outline", { colour: "Accent 2", transparency: 30 });
		expect(lines()[0]).toMatchObject({ kind: "solid", width: 0.75, colour: { transparency: 30 } });
		await tool.run("shape.line", { width: 6 });
		await tool.run("shape.no-outline");
		expect(lines()[0]).toEqual({ kind: "none", colour: null, width: 0 });
		await tool.run("shape.outline");
		expect(lines()[0]).toMatchObject({ width: 0.75, colour: { theme: "Accent 1" } });
	});

	it("keeps the colour, also a style's, when only the transparency changes", async () => {
		await draw("Rectangle");
		const before = lines().at(-1)?.colour;
		await tool.run("shape.outline", { transparency: 40 });
		await tool.run("shape.outline", { transparency: 50 });
		expect(lines().at(-1)?.colour).toEqual({ ...before, transparency: 50 });
		const saved = await savedLine();
		expect(saved).toContain('<a:shade val="50000"/><a:alpha val="50000"/>');
		expect(saved.match(/a:alpha/g)).toHaveLength(1);
	});

	it("writes a line's parts in order, and keeps the settings left out", async () => {
		await draw("Line");
		await tool.run("shape.line", { sketch: "curved", endType: "arrow", endWidth: "large" });
		await tool.run("shape.line", { endLength: "small", join: "bevel", dash: "round-dot" });
		expect(await settings()).toMatchObject({
			dash: "round-dot",
			cap: "round",
			join: "bevel",
			sketch: "curved",
			beginType: "none",
			endType: "arrow",
			endWidth: "large",
			endLength: "small",
		});
		const parts = ["a:prstDash", "a:bevel", "a:tailEnd", "a:extLst"];
		const saved = await savedLine();
		const places = parts.map((part) => saved.indexOf(`<${part}`));
		expect(places).not.toContain(-1);
		expect(places).toEqual([...places].sort((one, other) => one - other));
		await tool.run("shape.line", { sketch: "none" });
		expect(await savedLine()).not.toContain("a:extLst");
	});

	it("gives arrows to lines and open paths alone", async () => {
		await tool.run("select.none");
		expect(tool.state().disabled).toEqual(
			expect.arrayContaining(["shape.outline", "shape.no-outline", "shape.line"]),
		);
		await draw("Rectangle");
		await tool.run("shape.line", { endType: "arrow" });
		expect(await savedLine()).not.toContain("a:tailEnd");
		await draw("Arc");
		await tool.run("shape.line", { endType: "arrow" });
		expect(await savedLine()).toContain('<a:tailEnd type="triangle" w="med" len="med"/>');
	});

	it("answers bad arguments with a problem and changes nothing", async () => {
		await draw("Line");
		const { problem: _, ...before } = tool.state();
		const calls: [string, Record<string, unknown>][] = [
			["shape.outline", { colour: "Automatic" }],
			["shape.outline", { colour: null }],
			["shape.outline", { transparency: -1 }],
			["shape.line", {}],
			["shape.line", { width: 1585 }],
			["shape.line", { width: Number.NaN }],
			["shape.line", { width: "3" }],
			["shape.line", { dash: "toString" }],
			["shape.line", { width: 3, endType: 4 }],
		];
		for (const [command, args] of calls) {
			await expect(tool.run(command, args), JSON.stringify(args)).rejects.toThrow();
			const { problem, ...after } = tool.state();
			expect(problem, command).toBeTruthy();
			expect(after).toEqual(before);
		}
	});
});

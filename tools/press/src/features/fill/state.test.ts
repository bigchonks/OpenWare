import { strFromU8, unzipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

let session: Awaited<ReturnType<typeof createSession>>;

beforeEach(async () => {
	session = await createSession();
	await session.run("shape.draw", { shape: "Rectangle", x: 100, y: 100 });
	await session.run("shape.draw", { shape: "Oval", x: 300, y: 100 });
});

const select = (...names: string[]) => session.run("object.select", { objects: names });
const fill = (args: object) => session.run("shape.fill", { ...args });
const fills = () => session.state().objects.map((object) => object.fill);

async function documentXml(): Promise<string> {
	const files = unzipSync((await session.save()).bytes);
	return strFromU8(files["word/document.xml"] ?? new Uint8Array());
}

test("A transparency alone leaves each shape its own colour of the theme", async () => {
	await select("Oval 2");
	await fill({ colour: "Accent 3, Darker 25%" });
	await select("Rectangle 1", "Oval 2");
	await fill({ transparency: 40 });
	expect(fills()).toMatchObject([
		{ kind: "solid", colour: { theme: "Accent 1" } },
		{ kind: "solid", colour: { theme: "Accent 3, Darker 25%" } },
	]);
	expect((await documentXml()).match(/<a:alpha val="60000"\/>/g)).toHaveLength(2);
	await fill({});
	expect(await documentXml()).not.toContain("a:alpha");
});

test("A shape without a fill gets Accent 1 again, before its outline", async () => {
	await select("Rectangle 1");
	await session.run("shape.no-fill");
	expect(fills()[0]?.kind).toBe("none");
	await fill({});
	expect(fills()[0]?.colour?.theme).toBe("Accent 1");
	expect(await documentXml()).toMatch(/<\/a:prstGeom><a:solidFill>/);
});

test("Filling is one step of Undo, none where nothing changes, and Repeat fills the next shape", async () => {
	await select("Rectangle 1");
	await fill({ colour: "Dark Red" });
	await fill({ colour: "Dark Red" });
	expect(session.state().undo.filter((name) => name === "Shape Fill")).toHaveLength(1);
	await select("Oval 2");
	await session.run("edit.repeat");
	expect(fills().map((each) => each.colour?.hex)).toEqual(["#C00000", "#C00000"]);
	await session.run("edit.undo");
	expect(fills()[1]?.colour?.theme).toBe("Accent 1");
});

test("A group fills what it holds, and a line takes no fill", async () => {
	await select("Rectangle 1", "Oval 2");
	await session.run("arrange.group");
	await fill({ colour: "#00ff00" });
	const [group] = session.state().objects;
	expect(group?.children.map((child) => child.fill.colour?.hex)).toEqual(["#00FF00", "#00FF00"]);
	await session.run("shape.draw", { shape: "Line", x: 100, y: 400 });
	expect(session.state().disabled).toEqual(expect.arrayContaining(["shape.fill", "shape.no-fill"]));
});

test("What is no colour or no transparency is a problem and changes nothing", async () => {
	await select("Rectangle 1");
	const before = session.state().objects;
	for (const args of [{ colour: "Automatic" }, { colour: 7 }, { transparency: null }]) {
		await expect(fill(args)).rejects.toThrow();
		expect(session.state().problem).not.toBeNull();
	}
	expect(session.state().objects).toEqual(before);
});

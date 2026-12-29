// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { copyMaster } from "../../model/change-masters.ts";
import { changeSlides, documentPackage, presentation } from "../../model/document.ts";
import { readPart, withPart } from "../../model/package.ts";
import {
	childElements,
	findChild,
	replaceElement,
	withAttribute,
	type XmlElement,
} from "../../model/xml.ts";

let tool: ReturnType<typeof createSession>;

const masters = () => tool.state().presentation.masters;
const themeNames = () => masters().map(({ theme }) => theme.name);
const slideMasters = () => tool.state().slides.map(({ master }) => master);
const background = (slide = 1) => tool.state().slides[slide - 1]?.background.colour?.hex;
const accent1 = (master = 1) => masters()[master - 1]?.theme.colours.accent1;
const layoutNames = (master: number) => masters()[master - 1]?.layouts.map(({ name }) => name);
const applied = () => presentation()?.masters.map(({ theme }) => theme.variant);

/** Changes the root element of the part at `path`, as a file made elsewhere may have it. */
function edit(path: string | undefined, change: (root: XmlElement) => XmlElement): void {
	const pack = documentPackage();
	if (pack === null || path === undefined) throw new Error("There is no such part");
	changeSlides(withPart(pack, path, change(readPart(pack, path))));
}

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("slide.new", { layout: "Two Content" });
	await tool.run("slide.new", { layout: "Title Only" });
});

describe("design.theme", () => {
	it("gives a theme's master the eleven layouts, and names the step", async () => {
		await tool.run("design.theme", { theme: "Harbor" });
		expect(themeNames()).toEqual(["Harbor"]);
		expect(masters()[0]?.layouts).toHaveLength(11);
		expect(tool.state().history.undo[0]).toBe("Themes");
		await tool.run("edit.undo");
		expect(themeNames()).toEqual(["Openware"]);
	});

	it("keeps a layout that the theme has none like, and the placeholders on it", async () => {
		const layout = presentation()?.slides[1]?.layout;
		edit(layout?.path, (root) => {
			const content = findChild(root, "p:cSld");
			if (content === undefined) return root;
			return replaceElement(root, content, withAttribute(content, "name", "Two halves"));
		});
		const before = tool.state().slides[1];
		await tool.run("design.theme", { theme: "Slate" });
		const after = tool.state().slides[1];
		expect(after?.layout).toBe("Two halves");
		expect(after?.objects.map(({ name, left, width }) => ({ name, left, width }))).toEqual(
			before?.objects.map(({ name, left, width }) => ({ name, left, width })),
		);
		expect(masters()[0]?.layouts).toHaveLength(12);
		await tool.open([await tool.save()]);
		expect(tool.state().slides[1]?.layout).toBe("Two halves");
	});

	it("removes a master that its last slide leaves, and keeps one that is preserved", async () => {
		await tool.run("design.theme", { theme: "Ember", slides: "selected" });
		await tool.run("design.theme", { theme: "Bloom", slides: "selected" });
		expect(themeNames()).toEqual(["Openware", "Bloom"]);
		edit(presentation()?.masters[0]?.path, (root) => withAttribute(root, "preserve", "1"));
		await tool.run("design.theme", { theme: "Paper" });
		expect(themeNames()).toEqual(["Openware", "Paper"]);
		expect(slideMasters()).toEqual([2, 2, 2]);
	});

	it("lays the master out for the size of the slides", async () => {
		const main = "ppt/presentation.xml";
		edit(main, (root) => {
			const size = findChild(root, "p:sldSz");
			return size === undefined
				? root
				: replaceElement(root, size, withAttribute(size, "cx", "9144000"));
		});
		await tool.run("design.theme", { theme: "Atlas" });
		const title = tool.state().slides[2]?.objects[0];
		expect(title?.left).toBeCloseTo(49.5, 1);
		expect(title?.width).toBeCloseTo(621, 1);
	});

	it("applies to a presentation without slides", async () => {
		await tool.run("slide.select-all");
		await tool.run("slide.delete");
		await tool.run("design.theme", { theme: "Studio" });
		expect(themeNames()).toEqual(["Studio"]);
	});

	it("answers bad arguments with a problem and changes nothing", async () => {
		const before = documentPackage();
		for (const args of [{}, { theme: "Nowhere" }, { theme: 3 }, { theme: "Ember", slides: 1 }]) {
			await expect(tool.run("design.theme", args)).rejects.toThrow();
			expect(documentPackage()).toBe(before);
		}
	});
});

describe("design.variant", () => {
	it("goes from any variant to any other and back", async () => {
		await tool.run("design.theme", { theme: "Night" });
		const looks = new Map<number, unknown>();
		const look = () => ({ background: background(), colours: masters()[0]?.theme.colours });
		for (const variant of [1, 2, 3, 4]) {
			await tool.run("design.variant", { variant });
			looks.set(variant, look());
		}
		expect(background()).toBe("#F8FAFC");
		expect(accent1()).toBe("#F472B6");
		for (const variant of [3, 1, 4, 2]) {
			await tool.run("design.variant", { variant });
			expect(look()).toEqual(looks.get(variant));
			expect(applied()).toEqual([variant]);
		}
	});

	it("is kept in the file, and changes nothing when given again", async () => {
		await tool.run("design.variant", { variant: 4 });
		await tool.open([await tool.save()]);
		expect(applied()).toEqual([4]);
		const before = documentPackage();
		await tool.run("design.variant", { variant: 4 });
		expect(documentPackage()).toBe(before);
		await tool.run("design.variant", { variant: 1 });
		expect([background(), accent1()]).toEqual(["#FFFFFF", "#2563EB"]);
	});

	it("gives selected slides a second master with the layouts of the first", async () => {
		await tool.run("design.variant", { variant: 2, slides: "selected" });
		expect(slideMasters()).toEqual([1, 1, 2]);
		expect([1, 2, 3].map(background)).toEqual(["#FFFFFF", "#FFFFFF", "#111827"]);
		expect(layoutNames(2)).toEqual(layoutNames(1));
		await tool.open([await tool.save()]);
		expect(applied()).toEqual([1, 2]);
	});

	it("answers bad arguments with a problem and changes nothing", async () => {
		const before = documentPackage();
		for (const args of [{}, { variant: 0 }, { variant: 5 }, { variant: 1.5 }, { variant: "2" }]) {
			await expect(tool.run("design.variant", args)).rejects.toThrow();
			expect(documentPackage()).toBe(before);
		}
	});
});

it("gives every master and layout of the file an id of its own", async () => {
	await tool.run("design.theme", { theme: "Ember", slides: "selected" });
	const [pack, master] = [documentPackage(), presentation()?.masters[1]];
	if (pack === null || master === undefined) throw new Error("There is no second master");
	const copied = copyMaster(pack, master.path);
	const roots = [
		readPart(copied.pack, "ppt/presentation.xml"),
		...[...copied.pack.parts.keys()]
			.filter((path) => /^ppt\/slideMasters\/[^/]*$/.test(path))
			.map((path) => readPart(copied.pack, path)),
	];
	const lists = roots.map(
		(root) => findChild(root, "p:sldMasterIdLst") ?? findChild(root, "p:sldLayoutIdLst"),
	);
	const ids = lists.flatMap(childElements).map((each) => each.attributes.id);
	expect(ids).toHaveLength(3 + 3 * 11);
	expect(new Set(ids).size).toBe(ids.length);
});

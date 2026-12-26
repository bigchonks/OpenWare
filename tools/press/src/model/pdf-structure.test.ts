import { expect, test } from "vitest";
import { createSession } from "../headless.ts";
import { currentDocument } from "./document.ts";
import { PdfStructure } from "./pdf-structure.ts";
import { Tag } from "./pdf-tags.ts";

test("Nothing is told of a decorative object in a group, but of the others in it", async () => {
	const session = await createSession();
	const describe = async (name: string, text: string) => {
		await session.run("object.select", { objects: [name] });
		await session.run("object.alt-text", { text });
	};
	await session.run("shape.draw", { shape: "Rectangle", x: 100, y: 200, toX: 180, toY: 260 });
	await session.run("shape.draw", { shape: "Rectangle", x: 250, y: 200, toX: 330, toY: 260 });
	await describe("Rectangle 1", "A frame");
	await session.run("object.decorative", { on: true });
	await describe("Rectangle 2", "A square");
	await session.run("object.select", { objects: ["Rectangle 1", "Rectangle 2"] });
	await session.run("arrange.group");

	const altOf = () => {
		const [group] = currentDocument().drawings;
		const structure = new PdfStructure(currentDocument(), new Tag("Document"));
		return group && structure.ofObject(group)?.details.alt;
	};
	expect(altOf()).toBe("A square");
	await session.run("object.decorative", { on: true });
	expect(altOf()).toBeUndefined();
});

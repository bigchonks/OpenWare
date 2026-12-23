import { expect, test } from "vitest";
import {
	expectNear,
	makeDocument,
	makeLine,
	openFile,
	type Press,
	paragraphAt,
	place,
	random,
	saveDocx,
	select,
	TOLERANCE,
	textAt,
} from "./support.ts";
import { labelsOf, turnedOn } from "./support-paragraph.ts";

const turn = (tool: Press, direction: string) => tool.run("paragraph.direction", { direction });

test("press.text-direction.right-to-left", async () => {
	const line = makeLine(random("press.text-direction.right-to-left"));
	const tool = await openFile(line.file);
	await place(tool, 1);
	expect(paragraphAt(tool, 1).direction).toBe("left-to-right");
	await turn(tool, "right-to-left");
	expect(paragraphAt(tool, 1)).toMatchObject({ direction: "right-to-left", align: "right" });
	expect(tool.state().pressed).toContain("Align Right");
	expect(textAt(tool, 1)).toBe(line.paragraph(1).text);
	expect(turnedOn(paragraphAt(await saveDocx(tool), 1), "w:bidi")).toBe(true);
});

test("press.text-direction.mirror", async () => {
	const tool = await openFile(makeLine(random("press.text-direction.mirror")).file);
	const expectIndent = (left: number, right: number) => {
		const { indent } = paragraphAt(tool, 1);
		expectNear(indent.left, left, TOLERANCE.length, "the left indent");
		expectNear(indent.right, right, TOLERANCE.length, "the right indent");
	};
	await place(tool, 1);
	await tool.run("paragraph.align-right");
	await turn(tool, "right-to-left");
	await tool.run("paragraph.increase-indent");
	expect(paragraphAt(tool, 1)).toMatchObject({ direction: "right-to-left", align: "left" });
	expectIndent(0, 36);
	await turn(tool, "left-to-right");
	expect(paragraphAt(tool, 1)).toMatchObject({ direction: "left-to-right", align: "right" });
	expectIndent(36, 0);
	expect(turnedOn(paragraphAt(await saveDocx(tool), 1), "w:bidi")).toBe(false);
});

test("press.text-direction.scope", async () => {
	const tool = await openFile(makeDocument(random("press.text-direction.scope")).file);
	await select(tool, { paragraph: 7, start: 0, to: 9 });
	await turn(tool, "right-to-left");
	const directions = [6, 7, 8, 9, 10].map((number) => paragraphAt(tool, number).direction);
	expect(directions).toEqual([
		"left-to-right",
		...Array.from({ length: 3 }, () => "right-to-left"),
		"left-to-right",
	]);
	expect(labelsOf(tool, 7, 8, 9)).toEqual(["•", "•", "•"]);
});

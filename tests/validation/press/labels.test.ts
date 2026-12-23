import { expect, test } from "vitest";
import {
	dialogSettings,
	expectNear,
	expectSettings,
	find,
	newDocument,
	numberAt,
	openFixture,
	type Press,
	problemAfter,
	random,
	saveDocx,
	TOLERANCE,
	tableAt,
	tableCount,
	tableTexts,
	word,
} from "./support.ts";
import { finish, makeRecipients } from "./support-mailings.ts";

/** The labels' texts row by row, gap columns included, a line break read as the end of a paragraph. */
function sheet(tool: Press): string[][] {
	return tableTexts(tableAt(tool, 1)).map((row) => row.map((text) => text.replaceAll("\v", "\n")));
}

function expectPageSize(tool: Press, width: number, height: number): void {
	const [page] = tool.state().pages;
	expectNear(page?.width, width, TOLERANCE.length, "the page's width");
	expectNear(page?.height, height, TOLERANCE.length, "the page's height");
}

test("press.labels.full-page", async () => {
	const values = random("press.labels.full-page");
	const address = `${word(values)} ${word(values)}\n${word(values)}`;
	const tool = await newDocument();
	await tool.run("mail.labels", { address });
	expect(tool.state().document.name).toBe("Labels1");
	expect(tool.state().pages).toHaveLength(1);
	expectPageSize(tool, 595.3, 841.9);
	expect(tableCount(tool)).toBe(1);
	expect(sheet(tool)).toEqual(Array(7).fill([address, "", address, "", address]));
	const table = tableAt(await saveDocx(tool), 1);
	expect(table.columns).toHaveLength(5);
	for (const column of [1, 3, 5]) {
		const width = table.columns[column - 1];
		expectNear(width, 180, TOLERANCE.length, `the width of column ${column}`);
	}
	table.rows.forEach((row, index) => {
		const height = find(row.xml, "w:trPr/w:trHeight");
		expect(height?.attributes["w:hRule"], `row ${index + 1}`).toBe("exact");
		const points = (numberAt(height, "w:val") ?? 0) / 20;
		expectNear(points, 108, TOLERANCE.length, `the height of row ${index + 1}`);
	});
});

test("press.labels.single", async () => {
	const values = random("press.labels.single");
	const address = `${word(values)} ${word(values)}`;
	const [row, column] = [values.int(2, 10), values.int(2, 3)];
	const tool = await newDocument();
	await tool.run("mail.labels", {
		...{ address, print: "Single label", row, column },
		product: "5160",
	});
	expectPageSize(tool, 612, 792);
	// The labels are columns 1, 3 and 5, with a gap column after each but the last.
	const expected = Array.from({ length: 10 }, (_, at) =>
		Array.from({ length: 5 }, (_, cell) => {
			return at === row - 1 && cell === 2 * (column - 1) ? address : "";
		}),
	);
	expect(sheet(tool)).toEqual(expected);
});

test("press.labels.custom", async () => {
	const values = random("press.labels.custom");
	const [name, wide] = [word(values), word(values)];
	const text = word(values);
	const label = {
		...{ topMargin: 50, sideMargin: 50, verticalPitch: 100, horizontalPitch: 250 },
		...{ height: 100, width: 200, across: 2, down: 3, pageSize: "A4" },
	};
	const tool = await newDocument();
	await tool.run("mail.new-label", { name, ...label });
	expect(
		await problemAfter(tool, () => tool.run("mail.new-label", { ...label, name: wide, across: 4 })),
	).toBe("The labels do not fit on the page.");
	await tool.run("mail.labels", { address: text, product: name });
	expect(sheet(tool)).toEqual(Array(3).fill([text, "", text]));
});

test("press.labels.merge", async () => {
	const values = random("press.labels.merge");
	const list = makeRecipients(values, { count: values.int(3, 9) });
	const tool = await newDocument();
	await tool.run("mail.start", { type: "Labels", product: "L7160" });
	await tool.run("mail.select-recipients", { files: [list.file] });
	await tool.run("mail.insert-field", { field: "First Name" });
	await tool.run("mail.update-labels");
	expect(sheet(tool)[0]?.[2]).toBe("«Next Record»«First_Name»");
	expect((await finish(tool)).name).toBe("Labels1");
	expect(tool.state().document.name).toBe("Labels1");
	expect(tableCount(tool)).toBe(1);
	const name = (index: number) => list.people[index]?.first ?? "";
	expect(sheet(tool)).toEqual(
		Array.from({ length: 7 }, (_, row) => {
			const [one, two, three] = [0, 1, 2].map((column) => name(3 * row + column));
			return [one, "", two, "", three];
		}),
	);
});

test("press.labels.settings", async () => {
	const tool = await openFixture("fox.docx");
	expect(await dialogSettings(tool, "mail.labels")).toMatchObject({
		...{ useReturnAddress: false, print: "Full page of the same label" },
		...{ row: 1, column: 1, product: "L7160" },
	});
	await expectSettings(tool, "press.labels");
	// Row and Column have no range of their own, only the product's numbers: 7 and 3 for L7160.
	const single = { print: "Single label", row: 7, column: 3 };
	expect(await dialogSettings(tool, "mail.labels", single)).toMatchObject(single);
	expect(await dialogSettings(tool, "mail.labels", { product: "5160" })).toMatchObject({
		product: "5160",
	});
});

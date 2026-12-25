import { expect, fixtureFile, test } from "@openware/e2e";

test("lays the slides of the Slide Sorter out in rows", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await expect(tool.getByRole("status", { name: "Status" })).toHaveText("Slide 1 of 3");
	await tool.getByRole("button", { name: "Slide Sorter", exact: true }).click();
	const place = (name: string) =>
		tool
			.getByRole("listbox", { name: "Slide Sorter" })
			.getByRole("option", { name, exact: true })
			.boundingBox();
	await expect
		.poll(async () => {
			const [first, second] = [await place("Quarterly review"), await place("Agenda")];
			if (first === null || second === null) return "not shown";
			return second.y === first.y && second.x >= first.x + first.width ? "in a row" : "below";
		})
		.toBe("in a row");
});

import { beforeEach, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

let session: ReturnType<typeof createSession>;

const options = () => session.state().slides[0]?.objects.at(-1)?.table?.options;

beforeEach(async () => {
	session = createSession();
	await session.run("file.new");
	await session.run("table.insert", { columns: 3, rows: 3 });
});

it("turns each option of a table's style on and off", async () => {
	const before = options();
	expect(before).toMatchObject({ headerRow: true, bandedRows: true, totalRow: false });
	for (const [command, option] of [
		["table.header-row", "headerRow"],
		["table.total-row", "totalRow"],
		["table.banded-rows", "bandedRows"],
		["table.first-column", "firstColumn"],
		["table.last-column", "lastColumn"],
		["table.banded-columns", "bandedColumns"],
	] as const) {
		await session.run(command);
		expect(options(), command).toEqual({ ...before, [option]: !before?.[option] });
		await session.run(command, { on: before?.[option] });
		expect(options(), command).toEqual(before);
	}
});

it("changes nothing for an option that is so already, or for bad input", async () => {
	const steps = session.state().history.undo.length;
	await session.run("table.header-row", { on: true });
	await expect(session.run("table.header-row", { on: 1e12 })).rejects.toThrow();
	expect(session.state().history.undo).toHaveLength(steps);
	// Leaves the cell first, then the table.
	await session.run("select.none");
	await session.run("select.none");
	expect(session.state().disabled).toContain("table.header-row");
});

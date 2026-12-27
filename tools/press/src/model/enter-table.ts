import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { runCommand } from "./command-actions.ts";
import { sameWhere } from "./places.ts";
import type { TableBlock } from "./stories.ts";
import { cursorCell } from "./table-cells.ts";

/** Puts the cursor in a table's first cell, unless it is in the table already. */
export async function enterTable(
	session: HeadlessSession,
	{ number, story }: TableBlock,
): Promise<void> {
	const cursor = cursorCell();
	const isInside = cursor?.table === number && sameWhere(cursor.in ?? null, story.where);
	if (isInside) return;
	const cell = { table: number, row: 1, column: 1 };
	await runCommand(session, "text.place", {
		in: story.where === null ? cell : { ...cell, in: story.where },
	});
}

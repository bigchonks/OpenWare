import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { CornerHandles } from "../../../shared/ui/corner-handles.tsx";
import { t } from "../../../text.ts";
import { selectTable } from "../state.ts";

/** The move handles of the tables on a page that the cursor or the pointer is in. A click on one selects its table. */
export function TableHandles(props: { session: HeadlessSession; page: number }) {
	return (
		<CornerHandles
			page={props.page}
			kind="move"
			nameOf={(number) => t("table-select.handle", { number })}
			onClick={(table) => selectTable(props.session, table)}
		/>
	);
}

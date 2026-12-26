import { Show } from "solid-js";
import { FormatTableSections } from "../features/table-cells/index.ts";
import type { Session } from "../model/session.ts";
import { taskPane } from "../model/task-pane.ts";
import { t } from "../text.ts";
import { TaskPane } from "./task-pane.tsx";

/** The Format Table pane, while it is open: the sizes and margins of the table and its cells. */
export function FormatTablePane(props: {
	session: Session;
	isDisabled: (command: string) => boolean;
}) {
	return (
		<Show when={taskPane() === "format-table"}>
			<TaskPane title={t("format-table.title")}>
				<FormatTableSections session={props.session} isDisabled={props.isDisabled} />
			</TaskPane>
		</Show>
	);
}

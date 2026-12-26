import { Show } from "solid-js";
import { AltTextFields } from "../features/alt-text/index.ts";
import type { Session } from "../model/session.ts";
import { taskPane } from "../model/task-pane.ts";
import { t } from "../text.ts";
import { TaskPane } from "./task-pane.tsx";

/** The Alt Text pane, while it is open: what screen readers tell of the selected object. */
export function AltTextPane(props: { session: Session }) {
	return (
		<Show when={taskPane() === "alt-text"}>
			<TaskPane title={t("alt-text.title")}>
				<AltTextFields session={props.session} takesFocus />
			</TaskPane>
		</Show>
	);
}

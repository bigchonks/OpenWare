import { Show } from "solid-js";
import { IssueList } from "../features/accessibility/index.ts";
import type { Session } from "../model/session.ts";
import { taskPane } from "../model/task-pane.ts";
import { t } from "../text.ts";
import { MenuButton } from "./menu-button.tsx";
import { TaskPane } from "./task-pane.tsx";

/** The Accessibility pane, while it is open: what the check finds in the presentation now, and how to fix it. `isFixable` is off in a view that shows no objects to change. */
export function AccessibilityPane(props: { session: Session; isFixable: boolean }) {
	return (
		<Show when={taskPane() === "accessibility"}>
			<TaskPane title={t("accessibility.title")}>
				<IssueList
					session={props.session}
					fixMenu={(fixes) => (
						<MenuButton
							label={t("accessibility.actions")}
							hasArrow
							disabled={!props.isFixable}
							entries={fixes}
						/>
					)}
				/>
			</TaskPane>
		</Show>
	);
}

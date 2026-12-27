import { Show } from "solid-js";
import { AnimationTiming } from "../features/animations/index.ts";
import type { Session } from "../model/session.ts";
import { taskPane } from "../model/task-pane.ts";
import { t } from "../text.ts";
import { TaskPane } from "./task-pane.tsx";

/** The Animation Pane, while it is open: when the selected effects start and how long they take. */
export function AnimationPane(props: {
	session: Session;
	isDisabled: (command: string) => boolean;
}) {
	return (
		<Show when={taskPane() === "animation-pane"}>
			<TaskPane title={t("animation-pane.title")}>
				<AnimationTiming session={props.session} isDisabled={props.isDisabled} />
			</TaskPane>
		</Show>
	);
}

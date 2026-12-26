import { ArrowDown, ArrowUp } from "lucide-solid";
import { Show } from "solid-js";
import { ReadingOrderList } from "../features/accessibility/index.ts";
import { runCommand, type Session } from "../model/session.ts";
import { taskPane } from "../model/task-pane.ts";
import { t } from "../text.ts";
import { IconButton } from "./icon-button.tsx";
import { TaskPane } from "./task-pane.tsx";
import "./reading-order-pane.css";

/** The Reading Order pane, while it is open: the objects of the current slide in the order a screen reader reads them, to move earlier or later. */
export function ReadingOrderPane(props: {
	session: Session;
	isDisabled: (command: string) => boolean;
}) {
	let content: HTMLDivElement | undefined;
	const moving = (label: string, command: string) => ({
		label,
		disabled: props.isDisabled(command),
		run: () => {
			runCommand(props.session, command);
			// At an end of the list the button is disabled, and would lose the focus.
			if (!props.isDisabled(command)) return;
			content?.querySelector<HTMLElement>("[aria-selected='true']")?.focus();
		},
	});
	return (
		<Show when={taskPane() === "reading-order"}>
			<TaskPane title={t("reading-order.title")}>
				<div ref={content} class="reading-order-pane">
					<p class="reading-order-pane__hint">{t("reading-order.hint")}</p>
					<div class="reading-order-pane__moves">
						<IconButton
							action={moving(t("reading-order.up"), "review.reading-order-up")}
							icon={ArrowUp}
						/>
						<IconButton
							action={moving(t("reading-order.down"), "review.reading-order-down")}
							icon={ArrowDown}
						/>
					</div>
					<ReadingOrderList session={props.session} disabled={props.isDisabled("object.select")} />
				</div>
			</TaskPane>
		</Show>
	);
}

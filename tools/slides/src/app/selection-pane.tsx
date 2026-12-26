import { ArrowDown, ArrowUp } from "lucide-solid";
import { For, Show } from "solid-js";
import { collapseGroups, expandGroups, ObjectList } from "../features/selection-pane/index.ts";
import { runCommand, type Session } from "../model/session.ts";
import { taskPane } from "../model/task-pane.ts";
import { t } from "../text.ts";
import type { OrderActions } from "./editor-pane.tsx";
import { IconButton } from "./icon-button.tsx";
import type { MenuAction } from "./menu-list.tsx";
import { Shortcuts } from "./shortcuts.tsx";
import { TaskPane } from "./task-pane.tsx";
import "./selection-pane.css";

/** Runs an action that moves the row with the focus, and gives the row the focus back. */
function runInPlace(action: MenuAction): void {
	const focused = document.activeElement;
	action.run();
	if (focused instanceof HTMLElement) focused.focus({ preventScroll: true });
}

/** The Selection pane, while it is open: the objects of the current slide, to select, rename, show, hide and reorder them. */
export function SelectionPane(props: {
	session: Session;
	order: OrderActions;
	isDisabled: (command: string) => boolean;
}) {
	let content: HTMLDivElement | undefined;
	const inPane = (action: MenuAction, shortcut: string): MenuAction => ({
		...action,
		shortcut,
		run: () => runInPlace(action),
	});
	const forward = () => inPane(props.order.forward, "Ctrl+Shift+F");
	const backward = () => inPane(props.order.backward, "Ctrl+Shift+B");
	const all = () => [
		{ label: t("selection-pane.show-all"), command: "object.show-all" },
		{ label: t("selection-pane.hide-all"), command: "object.hide-all" },
	];
	return (
		<Show when={taskPane() === "selection-pane"}>
			<TaskPane title={t("selection-pane.title")}>
				<div ref={content} class="selection-pane">
					<div class="selection-pane__actions">
						<For each={all()}>
							{({ label, command }) => (
								<button
									type="button"
									disabled={props.isDisabled(command)}
									onClick={() => runCommand(props.session, command)}
								>
									{label}
								</button>
							)}
						</For>
						<div class="selection-pane__order icon-button--small">
							<IconButton action={forward()} icon={ArrowUp} />
							<IconButton action={backward()} icon={ArrowDown} />
						</div>
					</div>
					<ObjectList session={props.session} disabled={props.isDisabled("object.select")} />
				</div>
				<Shortcuts
					actions={[
						forward(),
						backward(),
						{ shortcut: "Alt+Shift+9", run: expandGroups },
						{ shortcut: "Alt+Shift+1", run: collapseGroups },
					]}
					within={() => content}
				/>
			</TaskPane>
		</Show>
	);
}

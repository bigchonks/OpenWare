import {
	BookOpen,
	ChevronLeft,
	ChevronRight,
	LayoutGrid,
	NotebookPen,
	PanelLeft,
	Presentation,
} from "lucide-solid";
import { Show } from "solid-js";
import { runCommand, type Session } from "../model/session.ts";
import { view } from "../model/view.ts";
import { t } from "../text.ts";
import { IconButton } from "./icon-button.tsx";
import type { MenuAction } from "./menu-list.tsx";
import "./view-buttons.css";

/** The status bar's buttons: `notes`, which shows or hides the notes pane, then one for each view and `show`, which starts the slide show, and in Reading View those that move through the show. */
export function ViewButtons(props: { session: Session; notes: MenuAction; show: MenuAction }) {
	const action = (label: string, command: string): MenuAction => ({
		label,
		run: () => runCommand(props.session, command),
	});
	const reading = (): MenuAction => ({
		label: t("view.reading"),
		checked: view() === "reading",
		run: () => runCommand(props.session, "view.reading", { on: view() !== "reading" }),
	});
	/** Shows Normal view with its panes at their default sizes. */
	const resetNormal = () => {
		runCommand(props.session, "view.normal");
		runCommand(props.session, "view.reset-panes");
	};
	return (
		<div class="view-buttons icon-button--small">
			<Show when={view() === "reading"}>
				<IconButton action={action(t("show.previous"), "show.previous")} icon={ChevronLeft} />
				<IconButton action={action(t("show.next"), "show.next")} icon={ChevronRight} />
			</Show>
			<Show when={view() === "normal"}>
				<IconButton action={props.notes} icon={NotebookPen} />
			</Show>
			<IconButton
				action={{ ...action(t("view.normal"), "view.normal"), checked: view() === "normal" }}
				icon={PanelLeft}
				onCtrlClick={resetNormal}
			/>
			<IconButton
				action={{
					...action(t("view.slide-sorter"), "view.slide-sorter"),
					checked: view() === "slide-sorter",
				}}
				icon={LayoutGrid}
			/>
			<IconButton action={reading()} icon={BookOpen} />
			<IconButton action={{ ...props.show, label: t("show.from-current") }} icon={Presentation} />
		</div>
	);
}

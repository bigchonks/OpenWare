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

/** The status bar's buttons: `notes`, which shows or hides the notes pane, then one for each view, and in Reading View those that move through the show. */
export function ViewButtons(props: { session: Session; notes: MenuAction }) {
	const action = (label: string, command: string): MenuAction => ({
		label,
		run: () => runCommand(props.session, command),
	});
	const reading = (): MenuAction => ({
		label: t("view.reading"),
		checked: view() === "reading",
		run: () => runCommand(props.session, "view.reading", { on: view() !== "reading" }),
	});
	// Slides has no slide show in a window of its own yet.
	const show = { label: t("show.from-current"), disabled: true, run: () => undefined };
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
			/>
			<IconButton
				action={{
					...action(t("view.slide-sorter"), "view.slide-sorter"),
					checked: view() === "slide-sorter",
				}}
				icon={LayoutGrid}
			/>
			<IconButton action={reading()} icon={BookOpen} />
			<IconButton action={show} icon={Presentation} />
		</div>
	);
}

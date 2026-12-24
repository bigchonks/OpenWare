import { ChevronLeft, ChevronRight, LayoutGrid, PenLine, X } from "lucide-solid";
import { showStatus } from "../features/show/index.ts";
import { runCommand, type Session } from "../model/session.ts";
import { t } from "../text.ts";
import { IconButton } from "./icon-button.tsx";
import type { MenuAction } from "./menu-list.tsx";
import "./show-controls.css";

/** The toolbar over the running show. `onSeeAll` opens the grid of all slides. */
export function ShowControls(props: { session: Session; onSeeAll: () => void }) {
	const action = (label: string, shortcut: string, command: string): MenuAction => ({
		label,
		shortcut,
		run: () => runCommand(props.session, command),
	});
	// Slides has no ink to draw in the show yet.
	const penTools = { label: t("show.pen-tools"), disabled: true, run: () => undefined };
	const seeAll = { label: t("show.see-all"), shortcut: "G", run: () => props.onSeeAll() };
	return (
		<div role="toolbar" aria-label={t("show.controls")} class="show-controls icon-button--small">
			<IconButton action={action(t("show.previous"), "P", "show.previous")} icon={ChevronLeft} />
			<IconButton action={action(t("show.next"), "N", "show.next")} icon={ChevronRight} />
			<IconButton action={penTools} icon={PenLine} />
			<IconButton action={seeAll} icon={LayoutGrid} />
			<p role="status" aria-label={showStatus()} class="show-controls__status">
				{showStatus()}
			</p>
			<IconButton action={action(t("show.end"), "Escape", "show.end")} icon={X} />
		</div>
	);
}

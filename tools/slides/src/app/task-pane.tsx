import { X } from "lucide-solid";
import type { JSX } from "solid-js";
import { focusText } from "../features/text/index.ts";
import { closeTaskPane } from "../model/task-pane.ts";
import { t } from "../text.ts";
import { IconButton } from "./icon-button.tsx";
import "./task-pane.css";

/** Closes the pane and puts the focus, which its Close button had, on the slide editor or the text being edited. */
function close(): void {
	closeTaskPane();
	document.querySelector<HTMLElement>(".slide-editor")?.focus({ preventScroll: true });
	focusText();
}

/** The side panel with the open task pane in it: its name, a button that closes it, and its settings. */
export function TaskPane(props: { title: string; children: JSX.Element }) {
	return (
		<section class="side-panel side-panel--closable task-pane" aria-labelledby="task-pane-title">
			<div class="panel-header">
				<h2 id="task-pane-title">{props.title}</h2>
				<IconButton action={{ label: t("pane.close"), run: close }} icon={X} />
			</div>
			{props.children}
		</section>
	);
}

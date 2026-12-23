import { X } from "lucide-solid";
import type { JSX } from "solid-js";
import { t } from "../text.ts";
import { IconButton } from "./icon-button.tsx";
import "./task-pane.css";

/** The side panel with the open task pane in it: its name, a button that closes it, and its settings. */
export function TaskPane(props: { title: string; onClose: () => void; children: JSX.Element }) {
	return (
		<section class="task-pane" aria-labelledby="task-pane-title">
			<div class="panel-header">
				<h2 id="task-pane-title">{props.title}</h2>
				<IconButton action={{ label: t("pane.close"), run: () => props.onClose() }} icon={X} />
			</div>
			{props.children}
		</section>
	);
}

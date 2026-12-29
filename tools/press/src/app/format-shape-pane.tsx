import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { onMount } from "solid-js";
import { FillSection } from "../features/fill/index.ts";
import { closeShapePane, TextBoxSection } from "../features/text-boxes/index.ts";
import type { CommandState } from "../model/command-actions.ts";
import { TaskPane } from "../shared/ui/task-pane.tsx";
import { t } from "../text.ts";
import "./format-shape-pane.css";

/** The Format Shape pane of the side panel, which follows the selection and has the focus as it opens. */
export function FormatShapePane(props: { session: HeadlessSession; state: CommandState }) {
	let pane: HTMLElement | undefined;
	onMount(() => pane?.querySelector("select")?.focus());
	return (
		<TaskPane
			class="format-shape-pane"
			title={t("shapes.format")}
			closeName={t("text-boxes.close-pane")}
			onReady={(made) => {
				pane = made;
			}}
			onClose={closeShapePane}
		>
			<FillSection session={props.session} state={props.state} />
			<h3>{t("text-boxes.layout")}</h3>
			<TextBoxSection session={props.session} state={props.state} />
		</TaskPane>
	);
}

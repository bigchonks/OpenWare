import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { onMount } from "solid-js";
import { CropSection, closePicturePane } from "../features/crop/index.ts";
import { AdjustSections } from "../features/picture-adjust/index.ts";
import type { CommandState } from "../model/command-actions.ts";
import { TaskPane } from "../shared/ui/task-pane.tsx";
import { t } from "../text.ts";
import "./format-picture-pane.css";

/** The Format Picture pane of the side panel, which follows the selection and has the focus as it opens. */
export function FormatPicturePane(props: { session: HeadlessSession; state: CommandState }) {
	let pane: HTMLElement | undefined;
	onMount(() => (pane?.querySelector<HTMLElement>("input:enabled") ?? pane)?.focus());
	return (
		<TaskPane
			class="format-picture-pane"
			title={t("pictures.format")}
			closeName={t("crop.close-pane")}
			onReady={(made) => {
				pane = made;
			}}
			onClose={closePicturePane}
		>
			<h3>{t("pictures.name")}</h3>
			<AdjustSections session={props.session} state={props.state} />
			<CropSection session={props.session} state={props.state} />
		</TaskPane>
	);
}

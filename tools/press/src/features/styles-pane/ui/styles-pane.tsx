import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { hasNoParagraph } from "../../../model/format-paragraphs.ts";
import { openStyleDialog } from "../../../model/style-dialogs.ts";
import { styleOptions } from "../../../model/style-options.ts";
import { TaskPane } from "../../../shared/ui/task-pane.tsx";
import { TickBox } from "../../../shared/ui/tick-box.tsx";
import { t } from "../../../text.ts";
import { changeOption, closeStylesPane, setIsSettingPane } from "../state.ts";
import { StyleList } from "./style-list.tsx";
import "./styles-pane.css";

/** The buttons at the end of the pane. Press can inspect and manage no styles yet. */
function PaneButtons() {
	return (
		<div class="styles-pane__buttons">
			<button
				type="button"
				disabled={hasNoParagraph()}
				onClick={() => openStyleDialog({ kind: "create" })}
			>
				{t("styles-pane.new")}
			</button>
			<button type="button" disabled>
				{t("styles-pane.inspector")}
			</button>
			<button type="button" disabled>
				{t("styles-pane.manage")}
			</button>
			<button type="button" onClick={() => setIsSettingPane(true)}>
				{t("styles-pane.options")}
			</button>
		</div>
	);
}

/** The Styles pane of the side panel: the styles to apply, and how they are listed. */
export function StylesPane(props: { session: HeadlessSession; styleBox: string }) {
	return (
		<TaskPane
			class="styles-pane"
			title={t("styles.styles")}
			closeName={t("styles-pane.close")}
			onClose={() => closeStylesPane(props.session)}
		>
			<StyleList session={props.session} styleBox={props.styleBox} />
			<div class="styles-pane__switches">
				<TickBox
					label={t("styles-pane.show-preview")}
					checked={styleOptions().showPreview}
					onChange={(showPreview) => changeOption(props.session, { showPreview })}
				/>
				<TickBox
					label={t("styles-pane.disable-linked")}
					checked={styleOptions().disableLinked}
					onChange={(disableLinked) => changeOption(props.session, { disableLinked })}
				/>
			</div>
			<PaneButtons />
		</TaskPane>
	);
}

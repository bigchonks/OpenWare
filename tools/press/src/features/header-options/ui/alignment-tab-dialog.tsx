import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { leaderStyle } from "../../../shared/leader-style.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { RadioChoices } from "../../../shared/ui/radio-choices.tsx";
import { t } from "../../../text.ts";
import {
	type AlignmentTab,
	acceptTab,
	closeDialog,
	isDialogOpen,
	TAB_ALIGNMENTS,
	TAB_EDGES,
	TAB_LEADERS,
	USUAL_TAB,
	writtenLeader,
} from "../state.ts";
import "./alignment-tab-dialog.css";

/** Asks where the text after an alignment tab goes, and what fills the space before it. */
export function AlignmentTabDialog(props: { session: HeadlessSession }) {
	const [settings, setSettings] = createSignal<AlignmentTab>(USUAL_TAB);
	const change = (changed: Partial<AlignmentTab>) => setSettings({ ...settings(), ...changed });
	return (
		<DefineDialog
			open={isDialogOpen("tab")}
			title={t("header-options.tab-title")}
			onOpen={() => setSettings(USUAL_TAB)}
			onAccept={() => void acceptTab(props.session, settings())}
			onClose={closeDialog}
		>
			<RadioChoices
				label={t("tabs.alignment")}
				hasHeading={true}
				choices={TAB_ALIGNMENTS.map((each) => [each, t(`tabs.alignment-${each}`)] as const)}
				chosen={settings().alignment}
				onChoose={(alignment) => change({ alignment })}
			/>
			<ListSetting
				label={t("header-options.relative-to")}
				choices={TAB_EDGES}
				chosen={settings().relativeTo}
				nameOf={(edge) => t(`header-options.relative-to-${edge}`)}
				onChoose={(relativeTo) => change({ relativeTo })}
			/>
			<RadioChoices
				label={t("tabs.leader")}
				hasHeading={true}
				choices={TAB_LEADERS.map((each) => [each, t(`header-options.leader-${each}`)] as const)}
				chosen={settings().leader}
				sampleOf={(leader) => (
					<span class="alignment-tab-dialog__leader" style={leaderStyle(writtenLeader(leader))} />
				)}
				onChoose={(leader) => change({ leader })}
			/>
		</DefineDialog>
	);
}

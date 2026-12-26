import type { Session } from "../../../model/session.ts";
import { SettingsDialog } from "../../../shared/ui/settings-dialog.tsx";
import { t } from "../../../text.ts";
import { columnsDialog, tabsDialog } from "../state.ts";
import { ColumnsSettings } from "./columns-settings.tsx";
import { TabsSettings } from "./tabs-settings.tsx";

/** The dialogs that ask for the columns of text and for the tab stops of its paragraphs. `onClosed` puts the focus back where it was. */
export function TextLayoutDialogs(props: { session: Session; onClosed: () => void }) {
	return (
		<>
			<SettingsDialog
				title={t("text-layout.columns")}
				class="columns-dialog"
				dialog={columnsDialog}
				firstField="input"
				onClosed={props.onClosed}
			>
				<ColumnsSettings session={props.session} />
			</SettingsDialog>
			<SettingsDialog
				title={t("text-layout.tabs")}
				class="tabs-dialog"
				dialog={tabsDialog}
				firstField="input"
				onClosed={props.onClosed}
			>
				<TabsSettings session={props.session} />
			</SettingsDialog>
		</>
	);
}

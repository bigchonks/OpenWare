import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import type { NoteKind } from "../../../model/note-place.ts";
import { RadioChoices } from "../../../shared/ui/radio-choices.tsx";
import { SettingDialog } from "../../../shared/ui/setting-dialog.tsx";
import { t } from "../../../text.ts";
import { askingArea, closeAreaDialog, showNotes } from "../state.ts";

/** Asks whether Show Notes goes to the footnotes or to the endnotes of a document that has both. */
export function ShowNotesDialog(props: { session: HeadlessSession }) {
	const [area, setArea] = createSignal<NoteKind>("footnote");
	const choices = () =>
		[
			["footnote", t("footnotes.view-footnotes")],
			["endnote", t("footnotes.view-endnotes")],
		] as const;
	const onOpen = (dialog: HTMLDialogElement) => {
		setArea("footnote");
		dialog.querySelector("input")?.focus();
	};
	const accept = () => {
		closeAreaDialog();
		showNotes(props.session, area());
	};
	return (
		<SettingDialog
			open={askingArea()}
			title={t("footnotes.show")}
			onOpen={onOpen}
			onAccept={accept}
			onClose={closeAreaDialog}
		>
			<RadioChoices
				label={t("footnotes.show")}
				choices={choices()}
				chosen={area()}
				onChoose={setArea}
				onAccept={accept}
			/>
		</SettingDialog>
	);
}

import { createSignal } from "solid-js";
import type { Arguments } from "../../../model/command.ts";
import { type FromText, USUAL_FROM_TEXT } from "../../../model/text-spaces.ts";
import { BorderSpaces } from "../../../shared/ui/border-spaces.tsx";
import { SettingDialog } from "../../../shared/ui/setting-dialog.tsx";
import { t } from "../../../text.ts";
import { shownBox } from "../state.ts";

/** Asks how far borders are from the text, and hands that back to Borders and Shading. */
export function FromTextDialog(props: {
	open: boolean;
	/** What is typed in the Borders and Shading tabs. */
	typed: Arguments;
	onType: (typed: Arguments) => void;
	onClose: () => void;
}) {
	const [spaces, setSpaces] = createSignal<FromText>(USUAL_FROM_TEXT);
	return (
		<SettingDialog
			open={props.open}
			title={t("borders.from-text-title")}
			onOpen={() => setSpaces(shownBox(props.typed).fromText ?? USUAL_FROM_TEXT)}
			onAccept={() => props.onType({ ...props.typed, fromText: spaces() })}
			onClose={props.onClose}
		>
			<BorderSpaces heading={t("borders.from-text")} spaces={spaces()} onChange={setSpaces} />
		</SettingDialog>
	);
}

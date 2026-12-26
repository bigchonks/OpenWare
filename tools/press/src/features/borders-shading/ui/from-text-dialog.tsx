import { createSignal, For } from "solid-js";
import {
	type FromText,
	MOST_FROM_TEXT,
	TEXT_SIDES,
	USUAL_FROM_TEXT,
} from "../../../model/box-settings.ts";
import { LengthField } from "../../../shared/ui/length-field.tsx";
import { SettingDialog } from "../../../shared/ui/setting-dialog.tsx";
import { t } from "../../../text.ts";

/** Asks how far borders are from the text, and hands that back to Borders and Shading. */
export function FromTextDialog(props: {
	open: boolean;
	/** The distances, or null where they differ in what is selected. */
	fromText: FromText | null;
	onAccept: (fromText: FromText) => void;
	onClose: () => void;
}) {
	const [spaces, setSpaces] = createSignal(USUAL_FROM_TEXT);
	const change = (side: keyof FromText, typed: number) => {
		if (!Number.isFinite(typed)) return;
		const space = Math.round(Math.min(MOST_FROM_TEXT, Math.max(0, typed)));
		setSpaces({ ...spaces(), [side]: space });
	};
	return (
		<SettingDialog
			open={props.open}
			title={t("borders.from-text-title")}
			onOpen={() => setSpaces(props.fromText ?? USUAL_FROM_TEXT)}
			onAccept={() => props.onAccept(spaces())}
			onClose={props.onClose}
		>
			<fieldset class="borders-dialog__spaces">
				<legend>{t("borders.from-text")}</legend>
				<For each={TEXT_SIDES}>
					{(side) => (
						<LengthField
							label={t(`borders.from-text-${side}`)}
							unit="pt"
							value={spaces()[side]}
							range={[0, MOST_FROM_TEXT]}
							step={1}
							onType={(value) => change(side, value)}
						/>
					)}
				</For>
			</fieldset>
		</SettingDialog>
	);
}

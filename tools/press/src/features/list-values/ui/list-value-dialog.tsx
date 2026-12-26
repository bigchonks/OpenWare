import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { LabelPreview } from "../../../shared/ui/label-preview.tsx";
import { LengthField } from "../../../shared/ui/length-field.tsx";
import { RadioChoices } from "../../../shared/ui/radio-choices.tsx";
import { TickBox } from "../../../shared/ui/tick-box.tsx";
import { t } from "../../../text.ts";
import {
	acceptValue,
	closeListDialog,
	listDialog,
	MOST_VALUE,
	openedValue,
	PREVIOUS_LIST,
	previewNumbers,
	type ValueSettings,
	WAYS,
} from "../state.ts";
import "./list-value-dialog.css";

/** Asks for the number of the cursor's list item, and stays open on a problem with it. */
export function ListValueDialog(props: { session: HeadlessSession }) {
	const [settings, setSettings] = createSignal<ValueSettings>(openedValue());
	const change = (changed: Partial<ValueSettings>) => setSettings({ ...settings(), ...changed });
	const isContinued = () => settings().how === PREVIOUS_LIST;
	return (
		<DefineDialog
			open={listDialog() === "value"}
			title={t("list-values.set-value")}
			onOpen={() => setSettings(openedValue())}
			onAccept={() => void acceptValue(props.session, settings())}
			onClose={closeListDialog}
		>
			<RadioChoices
				label={t("list-values.how")}
				choices={WAYS.map((way) => [way, t(`list-values.how-${way}`)] as const)}
				chosen={settings().how}
				onChoose={(how) => change({ how, advance: false })}
			/>
			<div class="list-value-dialog__advance">
				<TickBox
					label={t("list-values.advance")}
					checked={settings().advance}
					disabled={!isContinued()}
					onChange={(advance) => change({ advance })}
				/>
			</div>
			<LengthField
				label={t("list-values.value")}
				unit=""
				value={settings().value}
				range={[0, MOST_VALUE]}
				step={1}
				disabled={isContinued() && !settings().advance}
				onType={(value) => change({ value })}
			/>
			<LabelPreview labels={previewNumbers(settings().value)} format={{}} alignment="Left" />
		</DefineDialog>
	);
}

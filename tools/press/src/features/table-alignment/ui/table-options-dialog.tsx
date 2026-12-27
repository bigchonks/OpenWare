import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { closeOptions, optionsDialog } from "../../../model/table-options-dialog.ts";
import type { TableSettings } from "../../../model/table-settings.ts";
import { POINTS_PER_CENTIMETRE } from "../../../model/units.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { LengthField } from "../../../shared/ui/length-field.tsx";
import { TickBox } from "../../../shared/ui/tick-box.tsx";
import { t } from "../../../text.ts";
import { acceptTableOptions, SPACING_RANGE, shownTableSettings } from "../state.ts";
import { MarginFields } from "./margin-fields.tsx";
import "./table-options-dialog.css";

/** Asks for the margins of a table's cells, the spacing between them, and whether its columns fit what they hold. */
export function TableOptionsDialog(props: { session: HeadlessSession }) {
	const [typed, setTyped] = createSignal<Partial<TableSettings>>({});
	const type = (changed: Partial<TableSettings>) => setTyped({ ...typed(), ...changed });
	const shown = () => shownTableSettings(typed());
	return (
		<DefineDialog
			open={optionsDialog() === "table"}
			title={t("table-alignment.table-options")}
			onOpen={() => setTyped({})}
			onAccept={() => void acceptTableOptions(props.session, typed())}
			onClose={closeOptions}
		>
			<MarginFields
				heading={t("table-alignment.default-margins")}
				margins={shown()}
				onType={type}
			/>
			<fieldset class="table-options-dialog__part">
				<legend>{t("table-alignment.default-spacing")}</legend>
				<TickBox
					label={t("table-alignment.allow-spacing")}
					checked={shown().allowSpacing}
					onChange={(allowSpacing) => type({ allowSpacing })}
				/>
				<LengthField
					label={t("table-alignment.spacing")}
					unit={t("paragraph.centimetres")}
					value={shown().spacing}
					range={SPACING_RANGE}
					scale={POINTS_PER_CENTIMETRE}
					step={0.1}
					disabled={!shown().allowSpacing}
					onType={(spacing) => type({ spacing })}
				/>
			</fieldset>
			<fieldset class="table-options-dialog__part">
				<legend>{t("table-alignment.options")}</legend>
				<TickBox
					label={t("table-alignment.resize-to-fit")}
					checked={shown().resizeToFit}
					onChange={(resizeToFit) => type({ resizeToFit })}
				/>
			</fieldset>
		</DefineDialog>
	);
}

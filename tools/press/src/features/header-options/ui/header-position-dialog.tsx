import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { POINTS_PER_CENTIMETRE } from "../../../model/units.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { LengthField } from "../../../shared/ui/length-field.tsx";
import { t } from "../../../text.ts";
import {
	acceptDistances,
	closeDialog,
	DISTANCE_RANGE,
	type HeaderDistances,
	isDialogOpen,
	openedDistances,
} from "../state.ts";

/** Asks how far the headers and footers of the selected sections stand from the edges of their pages. */
export function HeaderPositionDialog(props: { session: HeadlessSession }) {
	const [distances, setDistances] = createSignal<HeaderDistances>(openedDistances());
	const field = (label: string, side: keyof HeaderDistances) => (
		<LengthField
			label={label}
			unit={t("paragraph.centimetres")}
			value={distances()[side]}
			range={DISTANCE_RANGE}
			scale={POINTS_PER_CENTIMETRE}
			step={0.1}
			onType={(length) => setDistances({ ...distances(), [side]: length })}
		/>
	);
	return (
		<DefineDialog
			open={isDialogOpen("position")}
			title={t("header-options.position-title")}
			onOpen={() => setDistances(openedDistances())}
			onAccept={() => void acceptDistances(props.session, distances())}
			onClose={closeDialog}
		>
			{field(t("header-options.from-top"), "header")}
			{field(t("header-options.from-bottom"), "footer")}
		</DefineDialog>
	);
}

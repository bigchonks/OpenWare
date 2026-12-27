import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { POINTS_PER_CENTIMETRE } from "../../../model/units.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { LengthField } from "../../../shared/ui/length-field.tsx";
import { t } from "../../../text.ts";
import {
	acceptCellSize,
	closeCellSize,
	isSizingCells,
	openedSize,
	type ShownSize,
	SIZE_RANGES,
} from "../state.ts";

/** Asks how high the rows and how wide the columns of the selected cells are, or of the cursor's. */
export function CellSizeDialog(props: { session: HeadlessSession }) {
	const [opened, setOpened] = createSignal<ShownSize>({ height: null, width: null });
	const [typed, setTyped] = createSignal<Partial<ShownSize>>({});
	const field = (side: keyof ShownSize, label: string) => (
		<LengthField
			label={label}
			unit={t("paragraph.centimetres")}
			value={typed()[side] ?? opened()[side]}
			range={SIZE_RANGES[side]}
			scale={POINTS_PER_CENTIMETRE}
			step={0.1}
			onType={(length) => setTyped({ ...typed(), [side]: length })}
		/>
	);
	return (
		<DefineDialog
			open={isSizingCells()}
			title={t("table-size.cell-size")}
			onOpen={() => {
				setOpened(openedSize());
				setTyped({});
			}}
			onAccept={() => void acceptCellSize(props.session, typed())}
			onClose={closeCellSize}
		>
			{field("height", t("table-size.row-height"))}
			{field("width", t("table-size.column-width"))}
		</DefineDialog>
	);
}

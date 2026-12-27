import type { TabProps } from "../state.ts";
import { TurnButtons } from "./turn-buttons.tsx";
import { WidthSetting } from "./width-setting.tsx";

/** How wide the selected columns are. */
export function ColumnTab(props: TabProps & { onTurn: (step: 1 | -1) => void }) {
	return (
		<>
			<WidthSetting
				name="columnWidth"
				width={props.shown.columnWidth}
				onType={(columnWidth) => props.onType({ columnWidth })}
			/>
			<TurnButtons line="column" onTurn={props.onTurn} />
		</>
	);
}

import type { Line } from "../../../model/next-table-cell.ts";
import { t } from "../../../text.ts";
import { hasNext, shownNumber } from "../state.ts";
import "./turn-buttons.css";

/** Tells which row or column a tab is about, and goes to the one before or after it. */
export function TurnButtons(props: { line: Line; onTurn: (step: 1 | -1) => void }) {
	return (
		<div class="turn-buttons">
			<span role="status">
				{t(`table-properties.${props.line}-number`, { number: shownNumber(props.line) })}
			</span>
			<button type="button" disabled={!hasNext(props.line, -1)} onClick={() => props.onTurn(-1)}>
				{t(`table-properties.previous-${props.line}`)}
			</button>
			<button type="button" disabled={!hasNext(props.line, 1)} onClick={() => props.onTurn(1)}>
				{t(`table-properties.next-${props.line}`)}
			</button>
		</div>
	);
}

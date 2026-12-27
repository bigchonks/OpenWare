import { Index } from "solid-js";
import { markCells, tileStyle } from "../app-tile.ts";
import { shortId } from "../format.ts";

/** A hotkey with a small pattern of its own, so a miner is recognised from page to page. */
export function Hotkey(props: { hotkey: string; full?: boolean }) {
	return (
		<span class="hotkey">
			<span class="mark" style={tileStyle(props.hotkey)} aria-hidden="true">
				<Index each={markCells(props.hotkey)}>
					{(filled) => <span classList={{ "mark__cell--filled": filled() }} />}
				</Index>
			</span>
			<code title={props.hotkey}>{props.full ? props.hotkey : shortId(props.hotkey)}</code>
		</span>
	);
}

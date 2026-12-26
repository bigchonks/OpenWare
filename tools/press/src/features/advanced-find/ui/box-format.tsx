import { Show } from "solid-js";
import type { FormatBox } from "../../../model/chosen-format.ts";
import { formatText } from "../state.ts";
import "./box-format.css";

/** The formatting chosen for a box of the Find and Replace dialog, which shows under it. */
export function BoxFormat(props: { box: FormatBox }) {
	return <Show when={formatText(props.box)}>{(text) => <p class="box-format">{text()}</p>}</Show>;
}

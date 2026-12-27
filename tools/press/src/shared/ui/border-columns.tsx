import { For, type JSX } from "solid-js";
import "./border-columns.css";

/** The settings of a tab of Borders and Shading, some below others in columns. */
export function BorderColumns(props: {
	/** The question before the columns of fields, where the tab has one. */
	first?: JSX.Element;
	columns: readonly JSX.Element[];
}) {
	return (
		<div class="border-columns">
			{props.first}
			<For each={props.columns}>
				{(column) => <div class="border-columns__fields">{column}</div>}
			</For>
		</div>
	);
}

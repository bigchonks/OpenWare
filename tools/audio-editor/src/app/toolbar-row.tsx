import { For, type JSX, Show } from "solid-js";
import { toolbarShown } from "../features/toolbars/index.ts";

export type NamedToolbar = [name: string, draw: () => JSX.Element];

/** A row of the frame holding `children`, then `toolbars`, each drawn while View > Toolbars shows it. On a phone it is one row that is swiped. */
export function ToolbarRow(props: {
	class: string;
	toolbars: NamedToolbar[];
	children?: JSX.Element;
}) {
	return (
		<div class={`toolbar frame__toolbars ${props.class}`}>
			{props.children}
			<For each={props.toolbars}>
				{([name, draw]) => <Show when={toolbarShown(name)}>{draw()}</Show>}
			</For>
		</div>
	);
}

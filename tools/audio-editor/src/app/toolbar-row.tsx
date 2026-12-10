import { For, type JSX, Show } from "solid-js";
import { toolbarShown } from "../features/toolbars/index.ts";

export type NamedToolbar = [name: string, draw: () => JSX.Element];

/** A row of the frame holding `toolbars`, each drawn while View > Toolbars shows it. */
export function ToolbarRow(props: { class: string; toolbars: NamedToolbar[] }) {
	return (
		<div class={props.class}>
			<For each={props.toolbars}>
				{([name, draw]) => <Show when={toolbarShown(name)}>{draw()}</Show>}
			</For>
		</div>
	);
}

import type { LucideProps } from "lucide-solid";
import type { Component } from "solid-js";
import type { MenuAction } from "../model/menu-action.ts";
import { IconButton } from "../shared/ui/icon-button.tsx";
import { MenuButton } from "../shared/ui/menu-button.tsx";
import "./split-button.css";

/** A button that applies what was chosen last, such as a bullet or a highlight colour, and the arrow beside it that opens the ones to choose from. */
export function SplitButton(props: {
	actions: {
		readonly button: MenuAction;
		readonly menu: { readonly submenu: readonly MenuAction[] };
	};
	icon: Component<LucideProps>;
	/** The name of the arrow. */
	arrow: string;
}) {
	return (
		<span class="split-button">
			<IconButton
				name={props.actions.button.label}
				action={props.actions.button}
				icon={props.icon}
			/>
			<MenuButton
				label={props.arrow}
				actions={props.actions.menu.submenu}
				disabled={props.actions.button.disabled}
				isArrow={true}
			/>
		</span>
	);
}

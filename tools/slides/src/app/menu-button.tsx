import type { LucideProps } from "lucide-solid";
import type { Component } from "solid-js";
import { type MenuEntry, MenuList } from "./menu-list.tsx";
import { PopupButton } from "./popup-button.tsx";

/** A menu of the menu bar, or with `icon` of a toolbar: a button that opens a list of actions (the WAI-ARIA menu button). */
export function MenuButton(props: {
	label: string;
	icon?: Component<LucideProps>;
	/** Whether an arrow follows the icon or name, for a button outside the menu bar that does no more than open its menu. */
	hasArrow?: boolean;
	disabled?: boolean;
	entries: readonly MenuEntry[];
}) {
	return (
		<PopupButton
			label={props.label}
			popup="menu"
			icon={props.icon}
			hasArrow={props.hasArrow}
			disabled={props.disabled}
		>
			{(id, close) => (
				<MenuList
					id={id}
					label={props.label}
					entries={props.entries}
					open
					onChoose={(action) => {
						close();
						action.run();
					}}
					onClose={close}
				/>
			)}
		</PopupButton>
	);
}

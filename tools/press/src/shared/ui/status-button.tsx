import type { LucideProps } from "lucide-solid";
import { type Component, createSignal } from "solid-js";
import type { MenuAction } from "../../model/menu-action.ts";
import { focusDocument } from "../focus-document.ts";
import { IconButton } from "./icon-button.tsx";
import { MenuList } from "./menu-list.tsx";
import "./status-button.css";

/** An icon button of the status bar, with a menu that a right-click opens. */
export function StatusButton(props: {
	name: string;
	action: MenuAction;
	icon: Component<LucideProps>;
	menuLabel: string;
	menu: readonly MenuAction[];
}) {
	const [open, setOpen] = createSignal(false);
	const onContextMenu = (event: MouseEvent) => {
		event.preventDefault();
		setOpen(true);
	};
	/** Closes the menu once the focus is neither in it nor on the button. */
	const onFocusOut = (event: FocusEvent & { currentTarget: HTMLElement }) => {
		const next = event.relatedTarget as Node | null;
		if (!event.currentTarget.contains(next)) setOpen(false);
	};
	const close = () => {
		setOpen(false);
		focusDocument();
	};
	const choose = (action: MenuAction) => {
		close();
		action.run?.();
	};
	return (
		<div
			class="menu status-button"
			role="none"
			onContextMenu={onContextMenu}
			onFocusOut={onFocusOut}
		>
			<IconButton name={props.name} action={props.action} icon={props.icon} />
			<MenuList
				label={props.menuLabel}
				actions={props.menu}
				open={open()}
				onChoose={choose}
				onClose={close}
			/>
		</div>
	);
}

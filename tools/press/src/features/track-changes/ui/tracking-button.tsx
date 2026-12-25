import { FilePenLine } from "lucide-solid";
import { createSignal } from "solid-js";
import type { MenuAction } from "../../../model/menu-action.ts";
import { focusDocument } from "../../../shared/focus-document.ts";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { MenuList } from "../../../shared/ui/menu-list.tsx";
import { t } from "../../../text.ts";
import "./tracking-button.css";

/** The status bar's toggle for Track Changes, with a menu that a right-click opens. */
export function TrackingButton(props: { action: MenuAction }) {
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
			class="menu tracking-button"
			role="none"
			onContextMenu={onContextMenu}
			onFocusOut={onFocusOut}
		>
			<IconButton name={props.action.label} action={props.action} icon={FilePenLine} />
			<MenuList
				label={t("tracking.menu")}
				actions={[props.action]}
				open={open()}
				onChoose={choose}
				onClose={close}
			/>
		</div>
	);
}

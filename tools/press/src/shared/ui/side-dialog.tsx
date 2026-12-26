import { type ComponentProps, createEffect, createUniqueId, type JSX, on, Show } from "solid-js";
import { focusDocument } from "../focus-document.ts";
import { DialogTabs } from "./dialog-tabs.tsx";
import "./side-dialog.css";

/** A dialog that stays open beside the document while the user edits it. */
export function SideDialog<Tab extends string>(props: {
	title: string;
	isWide?: boolean;
	/** How often it was asked for. Each time shows it, or goes back to it in the open one. */
	calls: number;
	isOpen: boolean;
	/** Its tabs with the one chosen, if it has any. */
	tabs?: Pick<ComponentProps<typeof DialogTabs<Tab>>, "tabs" | "chosen" | "onChoose">;
	/** Runs once it shows, to fill it in and focus its first field. */
	onShow: () => void;
	onClose: () => void;
	children: JSX.Element;
}) {
	const id = createUniqueId();
	let dialog: HTMLDialogElement | undefined;
	const show = () => {
		dialog?.show();
		props.onShow();
	};
	createEffect(on(() => props.calls, show, { defer: true }));
	createEffect(() => {
		if (props.isOpen || dialog?.open !== true) return;
		dialog.close();
		focusDocument();
	});
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "Escape" || event.defaultPrevented) return;
		event.preventDefault();
		props.onClose();
	};
	return (
		<dialog
			ref={dialog}
			class="side-dialog"
			classList={{ "side-dialog--wide": props.isWide }}
			aria-modal="false"
			aria-labelledby={`${id}-title`}
			onKeyDown={onKeyDown}
		>
			<h2 id={`${id}-title`}>{props.title}</h2>
			<Show when={props.tabs} fallback={<div class="side-dialog__panel">{props.children}</div>}>
				{(tabs) => (
					<>
						<DialogTabs id={id} labelledBy={`${id}-title`} {...tabs()} />
						<div
							id={`${id}-panel`}
							class="side-dialog__panel"
							role="tabpanel"
							aria-labelledby={`${id}-${tabs().chosen}`}
						>
							{props.children}
						</div>
					</>
				)}
			</Show>
		</dialog>
	);
}

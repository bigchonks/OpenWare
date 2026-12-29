import { createSignal, createUniqueId, For, type JSX } from "solid-js";
import { dismissOn } from "../dismiss.ts";
import { MoreIcon } from "../icons.tsx";

export interface RowAction {
	label: string;
	icon: JSX.Element;
	danger?: boolean;
	run: () => void;
}

/**
 * What can be done with one row, behind a button at its end. A right-click anywhere on the row
 * opens it too.
 */
export function RowMenu(props: { name: string; actions: RowAction[] }) {
	const [open, setOpen] = createSignal(false);
	const id = createUniqueId();
	let root: HTMLDivElement | undefined;
	let toggle: HTMLButtonElement | undefined;
	dismissOn(open, () => setOpen(false), { root: () => root, toggle: () => toggle });
	const onRow = (event: MouseEvent) => {
		event.preventDefault();
		setOpen(true);
		toggle?.focus();
	};
	return (
		<div
			ref={(element) => {
				root = element;
				queueMicrotask(() => element.closest("tr")?.addEventListener("contextmenu", onRow));
			}}
			class="row-menu"
		>
			<button
				ref={toggle}
				type="button"
				class="button button--small button--quiet button--icon row-menu__toggle"
				aria-expanded={open()}
				aria-controls={id}
				title="More"
				onClick={() => setOpen(!open())}
			>
				<MoreIcon />
				<span class="visually-hidden">More for {props.name}</span>
			</button>
			<div id={id} class="row-menu__panel" hidden={!open()}>
				<For each={props.actions}>
					{(action) => (
						<button
							type="button"
							class="row-menu__item"
							data-danger={action.danger === true ? "" : undefined}
							onClick={() => {
								setOpen(false);
								toggle?.focus();
								action.run();
							}}
						>
							{action.icon}
							{action.label}
						</button>
					)}
				</For>
			</div>
		</div>
	);
}

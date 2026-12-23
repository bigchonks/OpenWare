import { createSignal, createUniqueId, For, onCleanup, onMount, Show } from "solid-js";
import "./menu-button.css";

/** An action of the menus and toolbars. */
export interface MenuAction {
	readonly label: string;
	/** Its keys as the spec writes them, such as Ctrl+N. */
	readonly shortcut?: string;
	readonly disabled?: boolean;
	run(): void;
}

/** Moves the focus among a menu's items on the arrow keys, Home and End. */
function moveFocus(list: HTMLElement, event: KeyboardEvent): void {
	const items = [...list.querySelectorAll<HTMLElement>("[role='menuitem']:enabled")];
	const at = items.indexOf(document.activeElement as HTMLElement);
	const targets: Readonly<Record<string, number>> = {
		ArrowDown: (at + 1) % items.length,
		ArrowUp: (at - 1 + items.length) % items.length,
		Home: 0,
		End: items.length - 1,
	};
	const target = targets[event.key];
	if (target === undefined) return;
	event.preventDefault();
	items[target]?.focus();
}

/** An item, its shortcut shown beside its name and left out of its accessible name. */
function MenuItem(props: { action: MenuAction; onChoose: () => void }) {
	return (
		<button
			type="button"
			role="menuitem"
			tabindex="-1"
			disabled={props.action.disabled}
			aria-keyshortcuts={props.action.shortcut?.replace("Ctrl", "Control")}
			onClick={() => props.onChoose()}
		>
			{props.action.label}
			<Show when={props.action.shortcut}>
				{(shortcut) => (
					<span class="menu-button__shortcut" aria-hidden="true">
						{shortcut()}
					</span>
				)}
			</Show>
		</button>
	);
}

/** A menu of the menu bar: a button that opens a list of actions (the WAI-ARIA menu button). */
export function MenuButton(props: { label: string; actions: readonly MenuAction[] }) {
	const [open, setOpen] = createSignal(false);
	const id = createUniqueId();
	let root: HTMLDivElement | undefined;
	let trigger: HTMLButtonElement | undefined;
	let list: HTMLDivElement | undefined;

	const show = () => {
		setOpen(true);
		list?.querySelector<HTMLElement>("[role='menuitem']:enabled")?.focus();
	};
	const close = () => {
		setOpen(false);
		trigger?.focus();
	};
	const choose = (action: MenuAction) => {
		close();
		action.run();
	};
	const onKeyDown = (event: KeyboardEvent & { currentTarget: HTMLElement }) => {
		if (event.key === "Escape") close();
		else if (event.key === "Tab") setOpen(false);
		else moveFocus(event.currentTarget, event);
	};
	const onOutside = (event: PointerEvent) => {
		if (!root?.contains(event.target as Node)) setOpen(false);
	};
	onMount(() => document.addEventListener("pointerdown", onOutside));
	onCleanup(() => document.removeEventListener("pointerdown", onOutside));

	return (
		<div ref={root} class="menu">
			<button
				ref={trigger}
				type="button"
				class="quiet menu-button"
				aria-haspopup="menu"
				aria-expanded={open()}
				aria-controls={id}
				onClick={() => (open() ? close() : show())}
			>
				{props.label}
			</button>
			<div
				ref={list}
				class="menu__list"
				role="menu"
				id={id}
				aria-label={props.label}
				hidden={!open()}
				onKeyDown={onKeyDown}
			>
				<For each={props.actions}>
					{(action) => <MenuItem action={action} onChoose={() => choose(action)} />}
				</For>
			</div>
		</div>
	);
}

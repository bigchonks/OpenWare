import { createEffect, createSignal, For, type JSX, Show } from "solid-js";
import "./menu-list.css";

/** An action of the menus and toolbars. */
export interface MenuAction {
	readonly label: string;
	/** Its keys as the spec writes them, such as Ctrl+N. */
	readonly shortcut?: string;
	readonly disabled?: boolean;
	/** For an action that switches something on or off, whether it is on now. */
	readonly checked?: boolean;
	/** Draws a picture before the action's name, such as the one of a layout. */
	picture?(): JSX.Element;
	run(): void;
}

/** An item that opens a menu of more actions beside it. */
interface Submenu {
	readonly label: string;
	readonly disabled?: boolean;
	readonly items: readonly MenuAction[];
}

export type MenuEntry = MenuAction | Submenu;

/** The items of a menu that can be chosen now, without those of the submenus in it. */
function itemsOf(list: HTMLElement | undefined): HTMLElement[] {
	const item = "[role^='menuitem']:enabled";
	const items = list?.querySelectorAll<HTMLElement>(`:scope > ${item}, :scope > .menu > ${item}`);
	return [...(items ?? [])];
}

/** Moves the focus among a menu's items on the arrow keys, Home and End. Gives whether the key is one of them. */
function moveFocus(list: HTMLElement, key: string): boolean {
	const items = itemsOf(list);
	const at = items.indexOf(document.activeElement as HTMLElement);
	const targets: Readonly<Record<string, number>> = {
		ArrowDown: (at + 1) % items.length,
		ArrowUp: (Math.max(at, 0) - 1 + items.length) % items.length,
		Home: 0,
		End: items.length - 1,
	};
	const target = targets[key];
	if (target === undefined) return false;
	items[target]?.focus();
	return true;
}

/** What an item is to assistive technologies: one that switches something also tells whether it is on. */
function itemRole({ checked }: MenuAction) {
	if (checked === undefined) return { role: "menuitem" } as const;
	return { role: "menuitemcheckbox", "aria-checked": checked } as const;
}

/** An item, its shortcut shown beside its name and left out of its accessible name. */
function ActionItem(props: { action: MenuAction; onChoose: (action: MenuAction) => void }) {
	return (
		<button
			type="button"
			class="menu-list__item"
			{...itemRole(props.action)}
			tabindex="-1"
			disabled={props.action.disabled}
			aria-keyshortcuts={props.action.shortcut?.replace("Ctrl", "Control")}
			onClick={() => props.onChoose(props.action)}
		>
			{props.action.picture?.()}
			{props.action.label}
			<Show when={props.action.shortcut}>
				{(shortcut) => (
					<span class="menu-list__shortcut" aria-hidden="true">
						{shortcut()}
					</span>
				)}
			</Show>
		</button>
	);
}

/** An item that opens its submenu on Right Arrow, Enter, a click or hovering. */
function SubmenuItem(props: { submenu: Submenu; onChoose: (action: MenuAction) => void }) {
	const [open, setOpen] = createSignal(false);
	let trigger: HTMLButtonElement | undefined;
	const show = () => setOpen(!props.submenu.disabled);
	const close = () => {
		if (!open()) return;
		setOpen(false);
		trigger?.focus();
	};
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "ArrowRight") return;
		event.preventDefault();
		show();
	};
	return (
		<div class="menu" role="none" onPointerEnter={show} onPointerLeave={close}>
			<button
				ref={trigger}
				type="button"
				role="menuitem"
				tabindex="-1"
				disabled={props.submenu.disabled}
				aria-haspopup="menu"
				aria-expanded={open()}
				onClick={show}
				onKeyDown={onKeyDown}
			>
				{props.submenu.label}
			</button>
			<Show when={open()}>
				<MenuList
					label={props.submenu.label}
					entries={props.submenu.items}
					open
					isSubmenu
					onChoose={props.onChoose}
					onClose={close}
				/>
			</Show>
		</div>
	);
}

/** An item of a menu: an action, or a submenu. */
function MenuItem(props: { entry: MenuEntry; onChoose: (action: MenuAction) => void }) {
	const { entry } = props;
	if ("items" in entry) return <SubmenuItem submenu={entry} onChoose={props.onChoose} />;
	return <ActionItem action={entry} onChoose={props.onChoose} />;
}

/** Answers a key pressed in a menu: closes it on one of `closing`, or moves the focus among its items. */
function answerKey(
	event: KeyboardEvent & { currentTarget: HTMLElement },
	closing: readonly string[],
	close: () => void,
): void {
	const isClosing = closing.includes(event.key);
	if (!isClosing && !moveFocus(event.currentTarget, event.key)) return;
	// The menu that holds a submenu leaves the keys pressed in it alone.
	event.preventDefault();
	event.stopPropagation();
	if (isClosing) close();
}

/**
 * The items of a menu, the first of which has the focus once it is open. The arrow keys, Home and
 * End move between them, and Escape closes the menu, or Left Arrow a submenu.
 */
export function MenuList(props: {
	id?: string;
	label: string;
	entries: readonly MenuEntry[];
	open: boolean;
	isSubmenu?: boolean;
	/** Where a menu that no button opens lies in the window. */
	style?: JSX.CSSProperties;
	onChoose: (action: MenuAction) => void;
	onClose: () => void;
}) {
	let list: HTMLDivElement | undefined;
	createEffect(() => {
		if (props.open) itemsOf(list)[0]?.focus({ preventScroll: true });
	});
	const closing = () => (props.isSubmenu ? ["Escape", "ArrowLeft"] : ["Escape"]);
	return (
		<div
			ref={list}
			class="menu__list menu-list"
			role="menu"
			id={props.id}
			aria-label={props.label}
			hidden={!props.open}
			style={props.style}
			onKeyDown={(event) => answerKey(event, closing(), props.onClose)}
		>
			<For each={props.entries}>
				{(entry) => <MenuItem entry={entry} onChoose={props.onChoose} />}
			</For>
		</div>
	);
}

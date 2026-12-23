import { createEffect, createSignal, For, Show } from "solid-js";
import "./menu-list.css";

/** An action of the menus and toolbars. */
export interface MenuAction {
	readonly label: string;
	/** Its keys as the spec writes them, such as Ctrl+O; menus and tooltips show the first. */
	readonly shortcuts?: readonly string[];
	readonly disabled?: boolean;
	/** The actions of the submenu it opens instead of running. */
	readonly submenu?: readonly MenuAction[];
	run?(): void;
}

/** The items of a list that can be chosen, without those of its submenus. */
function itemsOf(list: HTMLElement): HTMLElement[] {
	const items = ":scope > [role='menuitem']:enabled, :scope > .menu > [role='menuitem']:enabled";
	return [...list.querySelectorAll<HTMLElement>(items)];
}

/** Moves the focus among a menu's items on the arrow keys, Home and End. */
function moveFocus(list: HTMLElement, key: string): boolean {
	const items = itemsOf(list);
	const at = items.findIndex((item) => item.matches(":focus"));
	const targets = new Map([
		["ArrowDown", (at + 1) % items.length],
		["ArrowUp", (Math.max(at, 0) - 1 + items.length) % items.length],
		["Home", 0],
		["End", items.length - 1],
	]);
	const target = targets.get(key);
	if (target !== undefined) items[target]?.focus();
	return target !== undefined;
}

/** Names an action, its shortcut shown beside the name and left out of the accessible name. */
function ItemText(props: { action: MenuAction }) {
	return (
		<>
			{props.action.label}
			<Show when={props.action.shortcuts?.[0]}>
				{(shortcut) => (
					<span class="menu-list__shortcut" aria-hidden="true">
						{shortcut()}
					</span>
				)}
			</Show>
		</>
	);
}

interface ItemProps {
	readonly action: MenuAction;
	readonly onChoose: (action: MenuAction) => void;
}

function Item(props: ItemProps) {
	return (
		<button
			type="button"
			role="menuitem"
			tabindex="-1"
			disabled={props.action.disabled}
			aria-keyshortcuts={props.action.shortcuts?.join(" ").replaceAll("Ctrl", "Control")}
			onMouseDown={(event) => event.preventDefault()}
			onPointerEnter={(event) => event.currentTarget.focus()}
			onClick={() => props.onChoose(props.action)}
		>
			<ItemText action={props.action} />
		</button>
	);
}

/** An item that opens a submenu on a click, Enter, Right Arrow or hovering, until the focus leaves both. */
function SubmenuItem(props: ItemProps) {
	const [open, setOpen] = createSignal(false);
	let trigger: HTMLButtonElement | undefined;
	const close = () => {
		trigger?.focus();
		setOpen(false);
	};
	const onFocusOut = (event: FocusEvent & { currentTarget: HTMLElement }) => {
		const { currentTarget, relatedTarget } = event;
		if (!(relatedTarget instanceof Node) || !currentTarget.contains(relatedTarget)) setOpen(false);
	};
	const onTriggerKey = (event: KeyboardEvent) => {
		if (event.key !== "ArrowRight") return;
		event.preventDefault();
		setOpen(true);
	};
	return (
		<div class="menu" role="none" onFocusOut={onFocusOut}>
			<button
				ref={trigger}
				type="button"
				role="menuitem"
				tabindex="-1"
				aria-haspopup="menu"
				aria-expanded={open()}
				onMouseDown={(event) => event.preventDefault()}
				onPointerEnter={() => setOpen(true)}
				onKeyDown={onTriggerKey}
				onClick={() => setOpen(true)}
			>
				<ItemText action={props.action} />
			</button>
			<MenuList
				label={props.action.label}
				actions={props.action.submenu ?? []}
				open={open()}
				isSubmenu={true}
				onChoose={props.onChoose}
				onClose={close}
			/>
		</div>
	);
}

/** A menu's list of actions, which takes the focus as it opens and closes on Escape. */
export function MenuList(props: {
	id?: string;
	label: string;
	actions: readonly MenuAction[];
	open: boolean;
	/** Whether Left Arrow closes it too. */
	isSubmenu?: boolean;
	onChoose: (action: MenuAction) => void;
	onClose: () => void;
}) {
	let list: HTMLDivElement | undefined;
	createEffect(() => {
		if (props.open && list !== undefined) (itemsOf(list)[0] ?? list).focus();
	});
	const closingKeys = () => (props.isSubmenu ? ["Escape", "ArrowLeft"] : ["Escape"]);
	const onKeyDown = (event: KeyboardEvent & { currentTarget: HTMLElement }) => {
		if (event.defaultPrevented) return;
		if (closingKeys().includes(event.key)) props.onClose();
		else if (!moveFocus(event.currentTarget, event.key)) return;
		event.preventDefault();
	};
	return (
		<div
			ref={list}
			class="menu__list"
			role="menu"
			tabindex="-1"
			id={props.id}
			aria-label={props.label}
			hidden={!props.open}
			onKeyDown={onKeyDown}
		>
			<For each={props.actions}>
				{(action) =>
					action.submenu === undefined ? (
						<Item action={action} onChoose={props.onChoose} />
					) : (
						<SubmenuItem action={action} onChoose={props.onChoose} />
					)
				}
			</For>
		</div>
	);
}

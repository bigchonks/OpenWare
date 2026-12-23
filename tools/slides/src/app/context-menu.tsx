import { createSignal, type JSX, onCleanup, onMount, Show } from "solid-js";
import { type MenuAction, type MenuEntry, MenuList } from "./menu-list.tsx";
import "./context-menu.css";

interface Point {
	readonly x: number;
	readonly y: number;
}

/** Moves an open menu back into the window where it runs off its end or bottom. */
function keepInWindow(menu: HTMLElement): void {
	const box = menu.getBoundingClientRect();
	const { clientWidth, clientHeight } = document.documentElement;
	const x = Math.min(0, clientWidth - box.right);
	const y = Math.min(0, clientHeight - box.bottom);
	menu.style.translate = `${x}px ${y}px`;
}

/**
 * Opens a menu where a right-click falls on what it holds, for the targets that `opensAt` accepts.
 * `onClose` puts the focus back when the menu closes for a choice or on Escape.
 */
export function ContextMenu(props: {
	label: string;
	entries: readonly MenuEntry[];
	opensAt: (target: Element) => boolean;
	onClose: () => void;
	children: JSX.Element;
}) {
	const [point, setPoint] = createSignal<Point | null>(null);
	let menu: HTMLDivElement | undefined;

	const open = (event: MouseEvent) => {
		if (!props.opensAt(event.target as Element)) return;
		event.preventDefault();
		setPoint({ x: event.clientX, y: event.clientY });
		const list = menu?.querySelector<HTMLElement>("[role='menu']");
		if (list) keepInWindow(list);
	};
	const close = () => {
		setPoint(null);
		props.onClose();
	};
	const choose = (action: MenuAction) => {
		setPoint(null);
		action.run();
		props.onClose();
	};
	const onOutside = (event: PointerEvent) => {
		if (!menu?.contains(event.target as Node)) setPoint(null);
	};
	onMount(() => document.addEventListener("pointerdown", onOutside));
	onCleanup(() => document.removeEventListener("pointerdown", onOutside));

	return (
		<div class="context-menu" role="none" onContextMenu={open}>
			{props.children}
			<div
				ref={menu}
				class="context-menu"
				role="none"
				onKeyDown={(event) => event.key === "Tab" && close()}
			>
				<Show when={point()}>
					{(place) => (
						<MenuList
							label={props.label}
							entries={props.entries}
							open
							style={{ left: `${place().x}px`, top: `${place().y}px` }}
							onChoose={choose}
							onClose={close}
						/>
					)}
				</Show>
			</div>
		</div>
	);
}

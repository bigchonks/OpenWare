import { For, onMount, Show } from "solid-js";
import { type LibraryApp, library } from "../../services/library.ts";
import { confirmUninstall } from "./uninstall.ts";

export interface MenuItem {
	label: string;
	run: () => void;
}

/** A menu that opens with its first item focused. The arrow keys go through it. */
export function Menu(props: {
	label: string;
	class?: string;
	items: MenuItem[];
	close: () => void;
}) {
	let list: HTMLDivElement | undefined;
	onMount(() => list?.querySelector("button")?.focus({ preventScroll: true }));
	const move = (event: KeyboardEvent) => {
		const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
		if (step === undefined || list === undefined) return;
		event.preventDefault();
		const buttons = [...list.querySelectorAll("button")];
		const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
		buttons.at((at + step) % buttons.length)?.focus();
	};
	return (
		<div
			ref={list}
			class={["launcher-menu", props.class].filter(Boolean).join(" ")}
			role="menu"
			tabindex="-1"
			aria-label={props.label}
			onKeyDown={move}
		>
			<For each={props.items}>
				{(item) => (
					<button
						type="button"
						role="menuitem"
						class="launcher-menu__item"
						onClick={() => {
							props.close();
							item.run();
						}}
					>
						{item.label}
					</button>
				)}
			</For>
		</div>
	);
}

/** What can be done with an installed app. A card has its own buttons to open and update it. */
export function AppMenu(props: {
	app: LibraryApp;
	open: boolean;
	onCard?: boolean;
	close: () => void;
}) {
	const items = (): MenuItem[] => {
		const { id, version } = props.app;
		const update = { label: `Update to ${version}`, run: () => void library.install(id) };
		return [
			...(props.onCard ? [] : [{ label: "Open", run: () => void library.start(id) }]),
			...(props.onCard || props.app.standing !== "update" ? [] : [update]),
			{ label: "Show in folder", run: () => void library.reveal(id) },
			{ label: "Uninstall", run: () => void confirmUninstall(props.app) },
		];
	};
	return (
		<Show when={props.open}>
			<Menu label={props.app.name} items={items()} close={props.close} />
		</Show>
	);
}

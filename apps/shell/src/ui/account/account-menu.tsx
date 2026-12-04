import { createEffect, createSignal, onCleanup } from "solid-js";
import { account } from "../../services/account.ts";
import { signOut } from "../../services/sign-in.ts";
import { CloudIcon, SignOutIcon, UserIcon } from "../icons.tsx";
import { Link } from "../link.tsx";
import { Avatar } from "./avatar.tsx";

/**
 * The signed-in user in the header: an avatar that opens the account's pages and Sign out. It
 * closes on Escape, on a press or focus outside it, and when one of its links is followed.
 */
export function AccountMenu() {
	const [open, setOpen] = createSignal(false);
	const user = () => account.state().user;
	const name = () => user()?.displayName ?? "";
	let root: HTMLDivElement | undefined;
	let toggle: HTMLButtonElement | undefined;

	const outside = (event: Event) => {
		if (event.target instanceof Node && root?.contains(event.target) !== true) setOpen(false);
	};
	const onEscape = (event: KeyboardEvent) => {
		if (event.key !== "Escape") return;
		event.stopPropagation();
		setOpen(false);
		toggle?.focus();
	};
	const followed = (event: Event) => {
		if (event.target instanceof Element && event.target.closest("a") !== null) setOpen(false);
	};
	// A press inside an app's frame reaches no listener here: the page only loses focus to it.
	const leftForFrame = () => {
		if (document.activeElement instanceof HTMLIFrameElement) setOpen(false);
	};
	createEffect(() => {
		if (!open()) return;
		document.addEventListener("pointerdown", outside);
		document.addEventListener("focusin", outside);
		window.addEventListener("blur", leftForFrame);
		root?.addEventListener("keydown", onEscape);
		root?.addEventListener("click", followed);
		onCleanup(() => {
			document.removeEventListener("pointerdown", outside);
			document.removeEventListener("focusin", outside);
			window.removeEventListener("blur", leftForFrame);
			root?.removeEventListener("keydown", onEscape);
			root?.removeEventListener("click", followed);
		});
	});

	return (
		<div ref={root} class="account-menu">
			<button
				ref={toggle}
				type="button"
				class="account-menu__toggle"
				aria-expanded={open()}
				aria-controls="account-menu"
				title="Account"
				onClick={() => setOpen(!open())}
			>
				<Avatar name={name()} size="small" />
				<span class="visually-hidden">Account: {name()}</span>
			</button>
			<div id="account-menu" class="account-menu__panel" hidden={!open()}>
				<p class="account-menu__who">
					<span class="account-menu__name">{name()}</span>
					<span class="account-menu__plan">
						{user()?.plan === "openware" ? "Openware plan" : "Free plan"}
					</span>
				</p>
				<Link href="/account" class="account-menu__item">
					<UserIcon size={18} />
					Account
				</Link>
				<Link href="/files?tab=cloud" class="account-menu__item">
					<CloudIcon size={18} />
					Cloud files
				</Link>
				<button
					type="button"
					class="account-menu__item"
					onClick={() => {
						setOpen(false);
						toggle?.focus();
						void signOut();
					}}
				>
					<SignOutIcon size={18} />
					Sign out
				</button>
			</div>
		</div>
	);
}

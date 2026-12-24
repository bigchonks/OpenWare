import { createSignal } from "solid-js";
import { account } from "../../services/account.ts";
import { signOut } from "../../services/sign-in.ts";
import { dismissOn } from "../dismiss.ts";
import { SignOutIcon, UserIcon } from "../icons.tsx";
import { Link } from "../link.tsx";
import { Avatar } from "./avatar.tsx";

/**
 * The signed-in user at the sidebar's foot: a row that opens the account's page and Sign out. It
 * closes on Escape, on a press or focus outside it, and when one of its links is followed.
 */
export function AccountMenu() {
	const [open, setOpen] = createSignal(false);
	const user = () => account.state().user;
	const name = () => user()?.displayName ?? "";
	let root: HTMLDivElement | undefined;
	let toggle: HTMLButtonElement | undefined;

	dismissOn(open, () => setOpen(false), { root: () => root, toggle: () => toggle });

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
				<span class="visually-hidden">Account: </span>
				<span class="account-menu__who">
					<span class="account-menu__name">{name()}</span>
					<span class="account-menu__plan">
						{user()?.plan === "openware" ? "Openware plan" : "Free plan"}
					</span>
				</span>
			</button>
			<div id="account-menu" class="account-menu__panel" hidden={!open()}>
				<Link href="/account" class="account-menu__item">
					<UserIcon size={18} />
					Account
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

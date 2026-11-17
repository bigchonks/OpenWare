import { createEffect, createSignal, type JSX, on, onCleanup, Show } from "solid-js";
import { releases } from "../../releases.ts";
import { router } from "../../router.ts";
import { account } from "../../services/account.ts";
import { AppsIcon, CloseIcon, FileIcon, MenuIcon, UserIcon } from "../icons.tsx";
import { Link } from "../link.tsx";
import { Logo } from "../logo.tsx";
import { ThemeSwitch } from "../theme-switch.tsx";

const isAt = (href: string) => router.path() === href || router.path().startsWith(`${href}/`);

function NavLink(props: { href: string; children: JSX.Element }) {
	return (
		<Link href={props.href} class="site-nav__link" current={isAt(props.href)}>
			{props.children}
		</Link>
	);
}

function AccountLink() {
	const signedIn = () => account.state().status === "signed-in";
	return (
		<Show
			when={signedIn()}
			fallback={
				<Link href="/account" class="button button--secondary" current={isAt("/account")}>
					Sign in
				</Link>
			}
		>
			<Link href="/account" class="site-nav__link site-header__account" current={isAt("/account")}>
				<UserIcon />
				Account
			</Link>
		</Show>
	);
}

/** The top bar on every page except the app workspace. */
export function SiteHeader() {
	const [open, setOpen] = createSignal(false);
	let menuButton: HTMLButtonElement | undefined;

	createEffect(on(router.path, () => setOpen(false), { defer: true }));

	const closeOnEscape = (event: KeyboardEvent) => {
		if (event.key !== "Escape" || !open()) return;
		setOpen(false);
		menuButton?.focus();
	};
	document.addEventListener("keydown", closeOnEscape);
	onCleanup(() => document.removeEventListener("keydown", closeOnEscape));

	// A link to the page already shown does not change the path, so any link in the header closes it.
	let header: HTMLElement | undefined;
	const closeOnLink = (event: MouseEvent) => {
		const link = event.target instanceof Element ? event.target.closest("a") : null;
		if (link !== null && header?.contains(link) === true) setOpen(false);
	};
	document.addEventListener("click", closeOnLink);
	onCleanup(() => document.removeEventListener("click", closeOnLink));

	return (
		<header ref={header} class="site-header">
			<div class="site-header__bar">
				<Link href="/" class="brand">
					<Logo />
					Suite
				</Link>
				<Show when={releases.environment() === "staging"}>
					<span class="badge badge--warning">Staging</span>
				</Show>
				<button
					ref={menuButton}
					type="button"
					class="button button--quiet button--icon site-header__menu-button"
					aria-expanded={open()}
					aria-controls="site-menu"
					title="Menu"
					onClick={() => setOpen(!open())}
				>
					<Show when={open()} fallback={<MenuIcon />}>
						<CloseIcon />
					</Show>
					<span class="visually-hidden">Menu</span>
				</button>
				<div id="site-menu" class="site-header__panel" data-open={open() ? "" : undefined}>
					<nav class="site-nav" aria-label="Main">
						<NavLink href="/apps">
							<AppsIcon />
							Apps
						</NavLink>
						<NavLink href="/files">
							<FileIcon />
							Files
						</NavLink>
					</nav>
					<div class="site-header__actions">
						<ThemeSwitch compact />
						<AccountLink />
					</div>
				</div>
			</div>
		</header>
	);
}

import { type JSX, Show } from "solid-js";
import { releases } from "../../releases.ts";
import { router } from "../../router.ts";
import { account } from "../../services/account.ts";
import { AppsIcon, FileIcon, HomeIcon, SettingsIcon, UserIcon } from "../icons.tsx";
import { Link } from "../link.tsx";
import { Logo } from "../logo.tsx";
import { QuickSearchButton } from "../quick-search.tsx";

const isAt = (href: string) =>
	href === "/"
		? router.path() === "/"
		: router.path() === href || router.path().startsWith(`${href}/`);

function NavLink(props: { href: string; class?: string; children: JSX.Element }) {
	return (
		<Link
			href={props.href}
			class={props.class === undefined ? "site-nav__link" : `site-nav__link ${props.class}`}
			current={isAt(props.href)}
		>
			{props.children}
		</Link>
	);
}

function AccountLink() {
	const signedIn = () => account.state().status === "signed-in";
	return (
		<Link
			href="/account"
			class={signedIn() ? "button button--quiet" : "button button--secondary"}
			current={isAt("/account")}
		>
			<Show when={signedIn()} fallback="Sign in">
				<UserIcon />
				Account
			</Show>
		</Link>
	);
}

/**
 * The top bar on every page except the app workspace: brand, main navigation, quick search and the
 * account. On a narrow screen the navigation is a tab bar along the bottom edge, with a Home tab.
 */
export function SiteHeader() {
	return (
		<header class="site-header">
			<div class="site-header__bar">
				<Link href="/" class="brand">
					<Logo />
					Suite
				</Link>
				<Show when={releases.environment() === "staging"}>
					<span class="badge badge--warning">Staging</span>
				</Show>
				<nav class="site-nav" aria-label="Main">
					<NavLink href="/" class="site-nav__link--home">
						<HomeIcon />
						Home
					</NavLink>
					<NavLink href="/apps">
						<AppsIcon />
						Apps
					</NavLink>
					<NavLink href="/files">
						<FileIcon />
						Files
					</NavLink>
					<NavLink href="/settings">
						<SettingsIcon />
						Settings
					</NavLink>
				</nav>
				<div class="site-header__actions">
					<QuickSearchButton class="site-header__search" />
					<AccountLink />
				</div>
			</div>
		</header>
	);
}

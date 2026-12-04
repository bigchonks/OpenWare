import { type JSX, Match, Show, Switch } from "solid-js";
import { releases } from "../../releases.ts";
import { router } from "../../router.ts";
import { account } from "../../services/account.ts";
import { openSignIn } from "../../services/sign-in.ts";
import { AccountMenu } from "../account/account-menu.tsx";
import { AppsIcon, FileIcon, HomeIcon, SettingsIcon } from "../icons.tsx";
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

/**
 * The account in the header: a Sign in button, or the signed-in user's menu. While the first
 * account check is on its way it holds the place, so a signed-in user never sees Sign in flash.
 */
function AccountControl() {
	const status = () => account.state().status;
	// The Account page shows the sign-in panel itself, so there the button leads to it.
	const signIn = () => {
		const panel = document.querySelector<HTMLElement>(".account-page .auth [data-autofocus]");
		if (panel === null) void openSignIn();
		else panel.focus();
	};
	return (
		<Switch>
			<Match when={status() === "loading"}>
				<span class="account-placeholder" aria-hidden="true" />
			</Match>
			<Match when={status() === "signed-in"}>
				<AccountMenu />
			</Match>
			<Match when={status() !== "signed-in"}>
				<button type="button" class="button button--secondary" onClick={signIn}>
					Sign in
				</button>
			</Match>
		</Switch>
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
					Openware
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
					<AccountControl />
				</div>
			</div>
		</header>
	);
}

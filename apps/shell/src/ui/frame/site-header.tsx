import { type JSX, Match, Show, Switch } from "solid-js";
import { releases } from "../../releases.ts";
import { router } from "../../router.ts";
import { account } from "../../services/account.ts";
import { sessionHref, sessions } from "../../services/sessions.ts";
import { openSignIn } from "../../services/sign-in.ts";
import { AccountMenu } from "../account/account-menu.tsx";
import {
	AppsIcon,
	DownloadIcon,
	FileIcon,
	HomeIcon,
	SettingsIcon,
	SidebarIcon,
} from "../icons.tsx";
import { Link } from "../link.tsx";
import { Logo } from "../logo.tsx";
import { OPENWARE_PAGE } from "../openware-download.tsx";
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

/** Leads back to the sessions running in this tab, while there are any. */
function SessionsLink() {
	return (
		<Show when={sessions.latest()}>
			{(session) => (
				<Link
					href={sessionHref(session())}
					class="button button--secondary site-header__sessions"
					title="Back to your open sessions"
				>
					<SidebarIcon />
					<span class="site-header__sessions-label">Sessions</span>
					<span class="site-header__count" aria-hidden="true">
						{sessions.open().length}
					</span>
				</Link>
			)}
		</Show>
	);
}

/** The way to the Openware app's downloads, on a release that has it. */
function DownloadLink() {
	return (
		<Show when={releases.openwareApp()}>
			<Link
				href={OPENWARE_PAGE}
				class="button button--primary site-header__download"
				current={isAt(OPENWARE_PAGE)}
			>
				<DownloadIcon />
				Download
			</Link>
		</Show>
	);
}

/**
 * The top bar on every page except the app workspace: brand, main navigation, quick search, the
 * desktop app's download and the account. On a narrow screen the navigation is a tab bar along the
 * bottom edge, with a Home tab.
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
					<SessionsLink />
					<QuickSearchButton class="site-header__search" />
					<DownloadLink />
					<AccountControl />
				</div>
			</div>
		</header>
	);
}

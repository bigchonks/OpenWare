import { createEffect, createMemo, type JSX, Match, on, Switch, untrack } from "solid-js";
import { releases } from "./releases.ts";
import { router } from "./router.ts";
import { FilesPage } from "./ui/files-page.tsx";
import { Home } from "./ui/home.tsx";
import { Link } from "./ui/link.tsx";
import { ModalHost } from "./ui/modal-host.tsx";
import { SettingsPage } from "./ui/settings-page.tsx";
import { ThemeSwitch } from "./ui/theme-switch.tsx";
import { ToastRegion } from "./ui/toast-region.tsx";
import { ToolAbout } from "./ui/tool-about.tsx";
import { ToolPage } from "./ui/tool-page.tsx";

function NotFound() {
	return (
		<section class="page">
			<h1>Page not found</h1>
			<Link href="/">Back to tools</Link>
		</section>
	);
}

function NavLink(props: { href: string; children: JSX.Element }) {
	const current = () =>
		props.href === "/" ? router.path() === "/" : router.path().startsWith(props.href);
	return (
		<Link href={props.href} class="shell-nav__link" current={current()}>
			{props.children}
		</Link>
	);
}

/** The tool as released when it was opened; ToolPage follows later releases from there. */
function ToolRoute(props: { id: string }) {
	const opened = untrack(() => releases.find(props.id));
	return opened === undefined ? <NotFound /> : <ToolPage tool={opened} />;
}

function Routes() {
	const route = router.route;
	// Keyed by id, not by the tool entry, so a release refresh never reloads an open tool.
	const toolId = createMemo(() => {
		const current = route();
		return current.name === "tool" ? current.id : undefined;
	});
	const aboutTool = () => {
		const current = route();
		return current.name === "about" ? releases.find(current.id) : undefined;
	};
	return (
		<Switch fallback={<NotFound />}>
			<Match when={route().name === "home"}>
				<Home />
			</Match>
			<Match when={route().name === "files"}>
				<FilesPage />
			</Match>
			<Match when={route().name === "settings"}>
				<SettingsPage />
			</Match>
			<Match when={toolId()} keyed>
				{(id) => <ToolRoute id={id} />}
			</Match>
			<Match when={aboutTool()}>{(tool) => <ToolAbout tool={tool()} />}</Match>
		</Switch>
	);
}

export function App() {
	createEffect(on(router.path, () => releases.refreshIfStale(), { defer: true }));
	return (
		<>
			<a class="skip-link" href="#content">
				Skip to content
			</a>
			<header class="shell-header">
				<Link href="/" class="shell-header__brand">
					Suite
				</Link>
				<nav class="shell-nav" aria-label="Main">
					<NavLink href="/">Tools</NavLink>
					<NavLink href="/files">Files</NavLink>
					<NavLink href="/settings">Settings</NavLink>
				</nav>
				<ThemeSwitch />
			</header>
			<main id="content" class="shell-main">
				<Switch>
					<Match when={releases.status() === "loading"}>
						<p class="page muted">Loading tools...</p>
					</Match>
					<Match when={releases.status() === "error"}>
						<div class="page" role="alert">
							The tool list could not be loaded. Check your connection and reload the page.
						</div>
					</Match>
					<Match when={releases.status() === "ready"}>
						<Routes />
					</Match>
				</Switch>
			</main>
			<ToastRegion />
			<ModalHost />
		</>
	);
}

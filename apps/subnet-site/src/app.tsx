import { createEffect, createMemo, For, Match, on, Switch } from "solid-js";
import logo from "./logo.svg";
import { AppPage } from "./pages/app-page.tsx";
import { GuidePageView, GuidesPage } from "./pages/guides-page.tsx";
import { LedgerPage } from "./pages/ledger-page.tsx";
import { OverviewPage } from "./pages/overview-page.tsx";
import { OwnerPage } from "./pages/owner-page.tsx";
import { RoundPage } from "./pages/round-page.tsx";
import { RoundsPage } from "./pages/rounds-page.tsx";
import { ScoresPage } from "./pages/scores-page.tsx";
import { SpecPage } from "./pages/spec-page.tsx";
import { href, type Route, route, SITE_NAME, titleFor } from "./router.ts";

const NAV: { path: string; label: string; pages: Route["page"][] }[] = [
	{ path: "", label: "Overview", pages: ["overview"] },
	{ path: "spec", label: "Spec", pages: ["spec", "app"] },
	{ path: "scores", label: "Scores", pages: ["scores"] },
	{ path: "rounds", label: "Rounds", pages: ["rounds", "round"] },
	{ path: "ledger", label: "Ledger", pages: ["ledger"] },
	{ path: "guides", label: "Guides", pages: ["guides", "guide"] },
];

/** Two features of one app are one page, as are two sections of a guide: each moves the focus and scrolls by itself. */
const samePage = (a: Route, b: Route | undefined) =>
	(a.page === "app" && b?.page === "app" && a.app === b.app) ||
	(a.page === "guide" && b?.page === "guide" && a.guide === b.guide);

function Pages() {
	const roundNumber = () => {
		const current = route();
		return current.page === "round" ? current.number : 0;
	};
	const appRoute = () => {
		const current = route();
		return current.page === "app" ? current : null;
	};
	const guideRoute = () => {
		const current = route();
		return current.page === "guide" ? current : null;
	};
	const ownerSection = () => {
		const current = route();
		return current.page === "owner" ? current.section : null;
	};
	const app = createMemo(() => appRoute()?.app ?? null);
	return (
		<Switch fallback={<p>This page does not exist.</p>}>
			<Match when={route().page === "overview"}>
				<OverviewPage />
			</Match>
			<Match when={route().page === "spec"}>
				<SpecPage />
			</Match>
			<Match when={app()} keyed>
				{(id) => <AppPage id={id} feature={appRoute()?.feature ?? null} />}
			</Match>
			<Match when={route().page === "rounds"}>
				<RoundsPage />
			</Match>
			<Match when={route().page === "round"}>
				<RoundPage number={roundNumber()} />
			</Match>
			<Match when={route().page === "ledger"}>
				<LedgerPage />
			</Match>
			<Match when={route().page === "scores"}>
				<ScoresPage />
			</Match>
			<Match when={route().page === "guides"}>
				<GuidesPage />
			</Match>
			<Match when={guideRoute()}>
				{(shown) => <GuidePageView guide={shown().guide} section={shown().section} />}
			</Match>
			<Match when={ownerSection()}>{(section) => <OwnerPage section={section()} />}</Match>
		</Switch>
	);
}

export function App() {
	let main: HTMLElement | undefined;
	createEffect(() => {
		document.title = titleFor(route());
	});
	// The header stays put when the page under it changes, so focus moves to the new page, where
	// a screen reader starts reading it. Not on first load, which leaves focus to the browser.
	createEffect(
		on(
			route,
			(current, previous) => {
				if (samePage(current, previous)) return;
				main?.focus({ preventScroll: true });
				window.scrollTo(0, 0);
			},
			{ defer: true },
		),
	);
	return (
		<>
			{/* A button, not a link to #content: routes live in the hash, so that link would
			    navigate to a page that does not exist. */}
			<button type="button" class="skip-link" onClick={() => main?.focus()}>
				Skip to content
			</button>
			<header class="header">
				<p class="site-name">
					<img src={logo} width="28" height="28" alt="" />
					{SITE_NAME}
				</p>
				<nav aria-label="Site">
					<ul class="nav">
						<For each={NAV}>
							{(item) => (
								<li>
									<a
										href={href(item.path)}
										aria-current={item.pages.includes(route().page) ? "page" : undefined}
									>
										{item.label}
									</a>
								</li>
							)}
						</For>
					</ul>
				</nav>
			</header>
			<main id="content" class="main" tabindex="-1" ref={main}>
				<Pages />
			</main>
		</>
	);
}

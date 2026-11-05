import { For, Match, Switch } from "solid-js";
import { GuidesPage } from "./pages/guides-page.tsx";
import { LedgerPage } from "./pages/ledger-page.tsx";
import { OverviewPage } from "./pages/overview-page.tsx";
import { OwnerPage } from "./pages/owner-page.tsx";
import { RoundPage } from "./pages/round-page.tsx";
import { RoundsPage } from "./pages/rounds-page.tsx";
import { ScoresPage } from "./pages/scores-page.tsx";
import { SpecPage } from "./pages/spec-page.tsx";
import { href, type Route, route } from "./router.ts";

const NAV: { path: string; label: string; pages: Route["page"][] }[] = [
	{ path: "", label: "Overview", pages: ["overview"] },
	{ path: "spec", label: "Spec", pages: ["spec"] },
	{ path: "rounds", label: "Rounds", pages: ["rounds", "round"] },
	{ path: "ledger", label: "Ledger", pages: ["ledger"] },
	{ path: "scores", label: "Scores", pages: ["scores"] },
	{ path: "guides", label: "Guides", pages: ["guides"] },
	{ path: "owner", label: "Owner", pages: ["owner"] },
];

export function App() {
	const roundNumber = () => {
		const current = route();
		return current.page === "round" ? current.number : 0;
	};
	return (
		<>
			<a class="skip-link" href="#content">
				Skip to content
			</a>
			<header class="header">
				<p class="site-name">Suite subnet</p>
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
			<main id="content" class="main" tabindex="-1">
				<Switch fallback={<p>This page does not exist.</p>}>
					<Match when={route().page === "overview"}>
						<OverviewPage />
					</Match>
					<Match when={route().page === "spec"}>
						<SpecPage />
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
					<Match when={route().page === "owner"}>
						<OwnerPage />
					</Match>
				</Switch>
			</main>
		</>
	);
}

import { createRoot, createSignal } from "solid-js";

export type Route =
	| { page: "overview" }
	| { page: "spec" }
	| { page: "rounds" }
	| { page: "round"; number: number }
	| { page: "ledger" }
	| { page: "scores" }
	| { page: "guides" }
	| { page: "owner" }
	| { page: "missing" };

const SIMPLE = ["spec", "rounds", "ledger", "scores", "guides", "owner"] as const;

/** Routes live in the URL hash, so the site works from any static host. */
export function parseRoute(hash: string): Route {
	const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean);
	const [first, second] = parts;
	if (first === undefined) return { page: "overview" };
	if (first === "rounds" && second !== undefined) {
		const number = Number(second);
		return Number.isInteger(number) && number >= 0 && parts.length === 2
			? { page: "round", number }
			: { page: "missing" };
	}
	const simple = SIMPLE.find((page) => page === first);
	return simple !== undefined && parts.length === 1 ? { page: simple } : { page: "missing" };
}

export const href = (path: string) => `#/${path}`;

export const SITE_NAME = "Openware subnet";

const PAGE_NAMES: Record<Exclude<Route["page"], "overview" | "round">, string> = {
	spec: "Spec",
	rounds: "Rounds",
	ledger: "Ledger",
	scores: "Scores",
	guides: "Guides",
	owner: "Owner",
	missing: "Page not found",
};

/** The document title for a route, so tabs and history entries tell the pages apart. */
export function titleFor(route: Route): string {
	if (route.page === "overview") return SITE_NAME;
	const name = route.page === "round" ? `Round ${route.number}` : PAGE_NAMES[route.page];
	return `${name} · ${SITE_NAME}`;
}

export const route = createRoot(() => {
	const [current, setCurrent] = createSignal(parseRoute(window.location.hash));
	window.addEventListener("hashchange", () => setCurrent(parseRoute(window.location.hash)));
	return current;
});

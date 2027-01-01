import { createRoot, createSignal } from "solid-js";
import { findGuide, type Guide } from "./guide-list.ts";
import { appName, featureName } from "./names.ts";

export const OWNER_SECTIONS = {
	home: "Home",
	merges: "Merges",
	releases: "Releases",
	ai: "AI and credits",
	controls: "Emergency controls",
};
export type OwnerSection = keyof typeof OWNER_SECTIONS;

export type Route =
	| { page: "overview" }
	| { page: "spec" }
	| { page: "app"; app: string; feature: string | null }
	| { page: "rounds" }
	| { page: "round"; number: number }
	| { page: "ledger" }
	| { page: "scores" }
	| { page: "guides" }
	| { page: "guide"; guide: Guide; section: string | null }
	| { page: "owner"; section: OwnerSection }
	| { page: "missing" };

const SIMPLE = ["spec", "rounds", "ledger", "scores", "guides"] as const;

const SPEC_ID = /^[a-z][a-z0-9.-]*$/;

function appRoute(parts: string[]): Route {
	const [app = "", feature = null] = parts;
	const known = parts.length <= 2 && parts.every((part) => SPEC_ID.test(part));
	return known ? { page: "app", app, feature } : { page: "missing" };
}

function ownerRoute(parts: string[]): Route {
	const [section = "home"] = parts;
	return parts.length <= 1 && Object.hasOwn(OWNER_SECTIONS, section)
		? { page: "owner", section: section as OwnerSection }
		: { page: "missing" };
}

function guideRoute(parts: string[]): Route {
	const [id = "", section = null] = parts;
	const guide = parts.length <= 2 ? findGuide(id) : undefined;
	return guide === undefined ? { page: "missing" } : { page: "guide", guide, section };
}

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
	if (first === "owner") return ownerRoute(parts.slice(1));
	if (first === "spec" && second !== undefined) return appRoute(parts.slice(1));
	if (first === "guides" && second !== undefined) return guideRoute(parts.slice(1));
	const simple = SIMPLE.find((page) => page === first);
	return simple !== undefined && parts.length === 1 ? { page: simple } : { page: "missing" };
}

export const href = (path: string) => `#/${path}`;

export const appHref = (app: string, feature?: string) =>
	href(feature === undefined ? `spec/${app}` : `spec/${app}/${feature}`);

export const guideHref = (guide: string, section?: string) =>
	href(section === undefined ? `guides/${guide}` : `guides/${guide}/${section}`);

export const ownerHref = (section: OwnerSection) =>
	href(section === "home" ? "owner" : `owner/${section}`);

export const SITE_NAME = "Openware subnet";

const PAGE_NAMES: Record<
	Exclude<Route["page"], "overview" | "round" | "app" | "guide" | "owner">,
	string
> = {
	spec: "Spec",
	rounds: "Rounds",
	ledger: "Ledger",
	scores: "Scores",
	guides: "Guides",
	missing: "Page not found",
};

function pageName(route: Exclude<Route, { page: "overview" }>): string {
	if (route.page === "round") return `Round ${route.number}`;
	if (route.page === "owner")
		return route.section === "home" ? "Owner" : `${OWNER_SECTIONS[route.section]} · Owner`;
	if (route.page === "guide") return `${route.guide.title} · Guides`;
	if (route.page !== "app") return PAGE_NAMES[route.page];
	const app = appName(route.app, undefined);
	return route.feature === null ? app : `${featureName(route.feature)} · ${app}`;
}

/** The document title for a route, so tabs and history entries tell the pages apart. */
export function titleFor(route: Route): string {
	if (route.page === "overview") return SITE_NAME;
	return `${pageName(route)} · ${SITE_NAME}`;
}

export const route = createRoot(() => {
	const [current, setCurrent] = createSignal(parseRoute(window.location.hash));
	window.addEventListener("hashchange", () => setCurrent(parseRoute(window.location.hash)));
	return current;
});

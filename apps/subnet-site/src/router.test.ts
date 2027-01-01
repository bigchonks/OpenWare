import { describe, expect, it } from "vitest";
import { findGuide, type Guide } from "./guide-list.ts";
import { parseRoute, type Route, titleFor } from "./router.ts";

const miner = findGuide("miner") as Guide;

describe("parseRoute", () => {
	it.each([
		["", { page: "overview" }],
		["#/", { page: "overview" }],
		["#/spec", { page: "spec" }],
		["#/spec/press", { page: "app", app: "press", feature: null }],
		["#/spec/press/press.crop", { page: "app", app: "press", feature: "press.crop" }],
		["#/spec/press/press.crop/x", { page: "missing" }],
		["#/spec/Press%20", { page: "missing" }],
		["#/rounds", { page: "rounds" }],
		["#/rounds/12", { page: "round", number: 12 }],
		["#/rounds/x", { page: "missing" }],
		["#/rounds/1/2", { page: "missing" }],
		["#/ledger", { page: "ledger" }],
		["#/guides", { page: "guides" }],
		["#/guides/miner", { page: "guide", guide: miner, section: null }],
		["#/guides/miner/3-register", { page: "guide", guide: miner, section: "3-register" }],
		["#/guides/nothing", { page: "missing" }],
		["#/guides/miner/a/b", { page: "missing" }],
		["#/owner", { page: "owner", section: "home" }],
		["#/owner/releases", { page: "owner", section: "releases" }],
		["#/owner/toString", { page: "missing" }],
		["#/owner/releases/x", { page: "missing" }],
		["#/nowhere", { page: "missing" }],
	])("parses %j", (hash, expected) => {
		expect(parseRoute(hash)).toEqual(expected);
	});
});

describe("titleFor", () => {
	it.each<[Route, string]>([
		[{ page: "overview" }, "Openware subnet"],
		[{ page: "rounds" }, "Rounds · Openware subnet"],
		[{ page: "round", number: 12 }, "Round 12 · Openware subnet"],
		[{ page: "app", app: "pdf-toolkit", feature: null }, "PDF toolkit · Openware subnet"],
		[{ page: "app", app: "press", feature: "press.crop" }, "Crop · Press · Openware subnet"],
		[{ page: "guide", guide: miner, section: null }, "Miner guide · Guides · Openware subnet"],
		[{ page: "ledger" }, "Ledger · Openware subnet"],
		[{ page: "owner", section: "home" }, "Owner · Openware subnet"],
		[{ page: "owner", section: "ai" }, "AI and credits · Owner · Openware subnet"],
		[{ page: "missing" }, "Page not found · Openware subnet"],
	])("names %j", (route, title) => {
		expect(titleFor(route)).toBe(title);
	});
});

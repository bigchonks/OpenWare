import { describe, expect, it } from "vitest";
import { parseRoute, type Route, titleFor } from "./router.ts";

describe("parseRoute", () => {
	it.each([
		["", { page: "overview" }],
		["#/", { page: "overview" }],
		["#/spec", { page: "spec" }],
		["#/rounds", { page: "rounds" }],
		["#/rounds/12", { page: "round", number: 12 }],
		["#/rounds/x", { page: "missing" }],
		["#/rounds/1/2", { page: "missing" }],
		["#/ledger", { page: "ledger" }],
		["#/owner", { page: "owner" }],
		["#/nowhere", { page: "missing" }],
	])("parses %j", (hash, expected) => {
		expect(parseRoute(hash)).toEqual(expected);
	});
});

describe("titleFor", () => {
	it.each<[Route, string]>([
		[{ page: "overview" }, "Suite subnet"],
		[{ page: "rounds" }, "Rounds · Suite subnet"],
		[{ page: "round", number: 12 }, "Round 12 · Suite subnet"],
		[{ page: "ledger" }, "Ledger · Suite subnet"],
		[{ page: "owner" }, "Owner · Suite subnet"],
		[{ page: "missing" }, "Page not found · Suite subnet"],
	])("names %j", (route, title) => {
		expect(titleFor(route)).toBe(title);
	});
});

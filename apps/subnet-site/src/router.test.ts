import { describe, expect, it } from "vitest";
import { parseRoute } from "./router.ts";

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

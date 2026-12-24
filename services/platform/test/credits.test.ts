import { describe, expect, it } from "vitest";
import { creditMonth, creditsProblem } from "../src/credits.ts";

const month = (made: string, now: string) => {
	const { period, renewsAt } = creditMonth(new Date(made), new Date(now));
	return [period, renewsAt.toISOString().slice(0, 10)];
};

describe("a month of credits", () => {
	it("starts on the day the account was made", () => {
		expect(month("2026-12-24T15:00:00Z", "2026-12-24T15:00:01Z")).toEqual([
			"2026-12-24",
			"2027-01-24",
		]);
		expect(month("2026-10-24T15:00:00Z", "2026-12-23T23:59:59Z")).toEqual([
			"2026-11-24",
			"2026-12-24",
		]);
		expect(month("2026-10-24T15:00:00Z", "2027-01-03T00:00:00Z")).toEqual([
			"2026-12-24",
			"2027-01-24",
		]);
	});

	it("starts on the last day of a month that is too short, and goes back to its day after", () => {
		const made = "2026-12-31T08:00:00Z";
		expect(month(made, "2027-02-27T00:00:00Z")).toEqual(["2027-01-31", "2027-02-28"]);
		expect(month(made, "2027-02-28T00:00:00Z")).toEqual(["2027-02-28", "2027-03-31"]);
		expect(month(made, "2027-03-30T00:00:00Z")).toEqual(["2027-02-28", "2027-03-31"]);
		expect(month(made, "2028-02-29T00:00:00Z")).toEqual(["2028-02-29", "2028-03-31"]);
	});
});

it("credits a month are whole numbers for both plans", () => {
	expect(creditsProblem({ free: 0, openware: 3000 })).toBeNull();
	expect(creditsProblem({ free: 1.5, openware: 3000 })).toContain("free");
	expect(creditsProblem({ free: 5 })).toContain("openware");
});

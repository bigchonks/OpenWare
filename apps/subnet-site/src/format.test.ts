import { describe, expect, it } from "vitest";
import {
	barPercent,
	formatCount,
	formatCountdown,
	formatCounts,
	formatDuration,
	formatLeft,
	formatNumber,
	formatPercent,
	formatUtc,
	numeric,
	shortCommit,
	shortId,
	signalLabel,
	text,
} from "./format.ts";

describe("formatNumber", () => {
	it("rounds to fixed digits", () => {
		expect(formatNumber(0.12345)).toBe("0.123");
		expect(formatNumber(1, 2)).toBe("1.00");
	});

	it("shows a dash for non-finite values", () => {
		expect(formatNumber(Number.NaN)).toBe("-");
	});
});

describe("formatPercent", () => {
	it("formats a fraction as a percent", () => {
		expect(formatPercent(0.256)).toBe("25.6%");
		expect(formatPercent(1, 0)).toBe("100%");
	});
});

describe("barPercent", () => {
	it.each([
		[0.5, 1, 50],
		[2, 1, 100],
		[-1, 1, 0],
		[0.25, 0.5, 50],
		[1, 0, 0],
		[Number.NaN, 1, 0],
	])("maps %s of %s to %s", (value, max, expected) => {
		expect(barPercent(value, max)).toBe(expected);
	});
});

describe("formatUtc", () => {
	it("formats an ISO timestamp in UTC", () => {
		expect(formatUtc("2026-11-04T09:05:03+00:00")).toBe("2026-11-04 09:05:03 UTC");
		expect(formatUtc("2026-11-04T09:05:03+02:00")).toBe("2026-11-04 07:05:03 UTC");
	});

	it("accepts a Date", () => {
		expect(formatUtc(new Date(Date.UTC(2026, 0, 2, 3, 4, 5)))).toBe("2026-01-02 03:04:05 UTC");
	});

	it("shows a dash for invalid input", () => {
		expect(formatUtc("not a date")).toBe("-");
	});
});

describe("formatDuration", () => {
	it.each([
		[0, "0s"],
		[45, "45s"],
		[600, "10m"],
		[5400, "1h 30m"],
		[3661, "1h 1m 1s"],
		[-5, "-"],
	])("formats %s seconds as %s", (seconds, expected) => {
		expect(formatDuration(seconds)).toBe(expected);
	});
});

describe("shortCommit", () => {
	it("keeps the first 8 characters", () => {
		expect(shortCommit("0123456789abcdef")).toBe("01234567");
	});

	it("shows a dash when there is no commit", () => {
		expect(shortCommit(null)).toBe("-");
		expect(shortCommit("")).toBe("-");
	});
});

describe("text", () => {
	it("reads a string and nothing else", () => {
		expect(text("pdf-toolkit")).toBe("pdf-toolkit");
		expect(text(12)).toBe("");
		expect(text(undefined)).toBe("");
	});
});

describe("numeric", () => {
	it("keeps a number, zero included", () => {
		expect(numeric(0)).toBe(0);
		expect(numeric(0.25)).toBe(0.25);
	});

	it.each([undefined, null, "", "0.5"])("does not read %j as a number", (value) => {
		expect(formatNumber(numeric(value))).toBe("-");
	});
});

describe("shortId", () => {
	it("keeps the first 12 characters", () => {
		expect(shortId("5FminerHotkey0123456789")).toBe("5FminerHotke");
		expect(shortId("abc")).toBe("abc");
	});

	it("is empty for a missing value", () => {
		expect(shortId(undefined)).toBe("");
	});
});

describe("formatCounts", () => {
	it("lists non-zero counts by status name", () => {
		expect(formatCounts({ scored: 3, merged: 1, rejected: 0 })).toBe("merged 1, scored 3");
	});

	it("says none when empty", () => {
		expect(formatCounts({})).toBe("none");
	});
});

describe("signalLabel", () => {
	it("turns a key into a label", () => {
		expect(signalLabel("hot_files")).toBe("Hot files");
		expect(signalLabel("size")).toBe("Size");
	});
});

describe("formatCountdown", () => {
	it.each([
		[3847, "1:04:07"],
		[247.9, "4:07"],
		[5, "0:05"],
		[-3, "0:00"],
	])("%d seconds read %s", (seconds, expected) => {
		expect(formatCountdown(seconds)).toBe(expected);
	});
});

describe("formatCount", () => {
	it("uses the plural for any count but one", () => {
		expect(formatCount(1, "feature")).toBe("1 feature");
		expect(formatCount(0, "criterion", "criteria")).toBe("0 criteria");
	});
});

describe("formatLeft", () => {
	it.each([
		[4099.79, "Work worth 4,100 left"],
		[25, "Work worth 25 left"],
		[0, "Everything is built"],
	])("says what %d is", (worth, expected) => {
		expect(formatLeft(worth)).toBe(expected);
	});
});

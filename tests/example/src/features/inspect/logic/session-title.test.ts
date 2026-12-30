import { describe, expect, it } from "vitest";
import { sessionTitle } from "./session-title.ts";

const inspected = (name: string) => ({ name, size: 1, checksum: "00000001" });

describe("sessionTitle", () => {
	it("names the session after the newest inspected file", () => {
		expect(sessionTitle([inspected("new.txt"), inspected("old.txt")])).toBe("new.txt");
	});

	it("cuts a long name to 120 characters without spaces at either end", () => {
		expect(sessionTitle([inspected(`  ${"a".repeat(119)} b.txt`)])).toBe("a".repeat(119));
		expect(sessionTitle([inspected("x".repeat(200))])).toHaveLength(120);
	});

	it("gives no title with nothing inspected or a blank name", () => {
		expect(sessionTitle([])).toBeUndefined();
		expect(sessionTitle([inspected("   ")])).toBeUndefined();
	});
});

import { describe, expect, it } from "vitest";
import { checksum } from "./checksum.ts";

describe("checksum", () => {
	it("computes Adler-32 through the WebAssembly crate", async () => {
		expect(await checksum(new TextEncoder().encode("Wikipedia").buffer)).toBe("11e60398");
		expect(await checksum(new ArrayBuffer(0))).toBe("00000001");
	});
});

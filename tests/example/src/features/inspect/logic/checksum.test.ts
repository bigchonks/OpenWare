import { describe, expect, it, vi } from "vitest";
import { checksum } from "./checksum.ts";

const crate = vi.hoisted(() => ({ failNextLoad: false }));

vi.mock("@crates/example-core", async (original) => {
	const actual = await original<{ default: () => Promise<unknown> }>();
	return {
		...actual,
		default: () => {
			if (!crate.failNextLoad) return actual.default();
			crate.failNextLoad = false;
			return Promise.reject(new Error("The crate did not load"));
		},
	};
});

describe("checksum", () => {
	it("computes Adler-32 through the WebAssembly crate", async () => {
		expect(await checksum(new TextEncoder().encode("Wikipedia").buffer)).toBe("11e60398");
		expect(await checksum(new ArrayBuffer(0))).toBe("00000001");
	});

	it("loads the crate again after a failed load", async () => {
		// A copy of the module that has not loaded the crate, whatever ran before this test.
		vi.resetModules();
		const fresh = await vi.importActual<{ checksum: typeof checksum }>("./checksum.ts");
		crate.failNextLoad = true;
		await expect(fresh.checksum(new ArrayBuffer(0))).rejects.toThrow("The crate did not load");
		expect(await fresh.checksum(new ArrayBuffer(0))).toBe("00000001");
	});
});

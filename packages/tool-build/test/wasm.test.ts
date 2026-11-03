import { describe, expect, it } from "vitest";
import { crateName, lockedVersion } from "../src/wasm.ts";

describe("crateName", () => {
	it("reads the package name, not a dependency name", () => {
		const manifest = '[package]\nname = "pdf-core"\n\n[dependencies]\nname = "other"\n';
		expect(crateName(manifest)).toBe("pdf-core");
	});

	it("fails without a package section", () => {
		expect(() => crateName('[workspace]\nmembers = ["x"]\n')).toThrow(/no \[package\] name/);
	});
});

describe("lockedVersion", () => {
	it("finds a package version in Cargo.lock", () => {
		const lock =
			'[[package]]\nname = "wasm-bindgen"\nversion = "0.2.130"\n\n[[package]]\nname = "x"\nversion = "1.0.0"\n';
		expect(lockedVersion(lock, "wasm-bindgen")).toBe("0.2.130");
		expect(lockedVersion(lock, "missing")).toBeUndefined();
	});
});

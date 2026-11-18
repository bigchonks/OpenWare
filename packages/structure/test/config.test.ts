import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { rustFunctions, stripRust } from "../src/check/rust-source.ts";
import { loadStructure, matchRole, parseStructure, StructureConfigError } from "../src/config.ts";
import { toCamel, toKebab, toPascal, toSnake } from "../src/names.ts";
import { REPO } from "./helpers.ts";

const structure = loadStructure(REPO);
const roleOf = (path: string) => matchRole(structure, path)?.id;

describe("structure.yaml", () => {
	it("keeps the declared role order", () => {
		const ids = structure.roles.map((role) => role.id);
		expect(ids.slice(0, 3)).toEqual(["manifest", "package", "tsconfig"]);
		expect(ids.indexOf("crate-api")).toBeLessThan(ids.indexOf("crate-module"));
	});

	it.each([
		["tools/example/crates/example-core/src/lib.rs", "crate-api"],
		["tools/example/crates/example-core/src/adler32.rs", "crate-module"],
		["tools/example/src/features/inspect/logic/checksum.test.ts", "unit-test"],
		["tools/example/src/features/inspect/logic/checksum.ts", "logic"],
		["tools/example/src/shared/format-bytes.test.ts", "unit-test"],
		["tools/example/src/features/inspect/ui/inspect-panel.tsx", "component"],
		["tools/example/src/features/inspect/index.ts", "feature-api"],
		["tools/example/bench/inspect.yaml", "bench"],
		["tools/example/bench/inspect.spec.ts", "bench-flow"],
		["tools/example/bench/checksum_bench.rs", "bench-source"],
		["tools/example/tests/e2e/inspect/inspect.spec.ts", "e2e-test"],
		["tools/example/src/helpers.ts", undefined],
	])("matches %s to %s", (path, role) => {
		expect(roleOf(path)).toBe(role);
	});

	it("rejects unknown keys and unknown roles in imports", () => {
		const text = readFileSync(join(REPO, "structure.yaml"), "utf8");
		expect(() => parseStructure(`${text}\nextra: 1\n`)).toThrow(StructureConfigError);
		expect(() => parseStructure(text.replace("  entry: [app,", "  entri: [app,"))).toThrow(
			/unknown role "entri"/,
		);
		expect(() =>
			parseStructure(text.replace("[entry-style, app-style,", "[entry-styles, app-style,")),
		).toThrow(/style\.roles: unknown role "entry-styles"/);
	});

	it("reads the Rust paths and macros no tool may use", () => {
		const text = readFileSync(join(REPO, "structure.yaml"), "utf8");
		expect(structure.rust.forbiddenPaths).toContain("std::net");
		expect(structure.rust.forbiddenPaths).toContain("TcpStream");
		expect(structure.rust.forbiddenMacros).toEqual(["include"]);
		expect(() =>
			parseStructure(text.replace("forbidden_macros: [include]", 'forbidden_macros: ["include!"]')),
		).toThrow(StructureConfigError);
		expect(() => parseStructure(text.replace("[std::net,", '["std::(net|fs)",'))).toThrow(
			StructureConfigError,
		);
		const none = parseStructure(text.replace(/\n {2}forbidden_macros: \[include\]/, ""));
		expect(none.rust.forbiddenMacros).toEqual([]);
	});
});

describe("names", () => {
	it("converts between styles", () => {
		expect(toKebab("mergePages")).toBe("merge-pages");
		expect(toKebab("InspectPanel")).toBe("inspect-panel");
		expect(toCamel("merge-pages")).toBe("mergePages");
		expect(toPascal("inspect-panel")).toBe("InspectPanel");
		expect(toSnake("AdlerExtra")).toBe("adler_extra");
	});
});

describe("Rust source scanning", () => {
	it("blanks comments, strings and chars but keeps lifetimes and line breaks", () => {
		const source = `fn a<'a>(x: &'a str) -> char { // unsafe\n    let s = "unsafe"; /* unsafe */ 'u' }`;
		const stripped = stripRust(source);
		expect(stripped).not.toContain("unsafe");
		expect(stripped).toContain("<'a>");
		expect(stripped.length).toBe(source.length);
		expect(stripped.split("\n")).toHaveLength(2);
	});

	it.each([
		["a raw C string", 'const A: &CStr = cr#"a"b"#; unsafe // "'],
		["a raw byte string", 'const A: &[u8] = br#"a"b"#; unsafe // "'],
		["a C string", 'const A: &CStr = c"a"; unsafe // "'],
		["a char outside the basic plane", `const A: [char; 2] = ['\u{1F600}','"']; unsafe // "`],
		["an escaped quote char", `const A: [char; 2] = ['\\'','"']; unsafe // "`],
	])("stays in step after %s", (_name, source) => {
		const stripped = stripRust(source);
		expect(stripped).toContain("unsafe");
		expect(stripped).not.toContain('"');
		expect(stripped.length).toBe(source.length);
	});

	it("measures functions, ignoring self and generic parentheses", () => {
		const source =
			"impl X {\n    fn run<F: Fn(u8) -> u8>(&mut self, f: F, data: &[u8]) -> u8 {\n        if data.is_empty() && true { 0 } else { f(1) }\n    }\n}\n";
		expect(rustFunctions(source)).toEqual([
			{ name: "run", line: 2, endLine: 4, lines: 3, params: 2, complexity: 3 },
		]);
	});
});

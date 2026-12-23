import { afterAll, describe, expect, it } from "vitest";
import { cleanupRepos, exampleRepo } from "./helpers.ts";

const PROJECT = `  - id: beta
    kind: native
    paths: [tools/beta/**]
    emission_share: 0
    spec: product/spec/beta.yaml
    allowed_packages: []
`;

/** The lines of a native tool's file that reach past the platform's crate. */
function reaches(source: string, path = "model/state.rs"): (number | undefined)[] {
	const repo = exampleRepo();
	repo.edit("product/projects.yaml", (text) => `${text.trimEnd()}\n${PROJECT}`);
	repo.write(`tools/beta/src/${path}`, source);
	return repo
		.findings()
		.filter((found) => found.rule === "rust-platform-only")
		.map((found) => found.line);
}

afterAll(cleanupRepos);

describe("what a native tool reaches only through the platform's crate", () => {
	it("is found where it is written out", () => {
		expect(reaches("fn read() {\n    let _ = std::fs::read(path);\n}\n")).toEqual([2]);
		expect(reaches("use rfd::FileDialog;\n")).toEqual([1]);
	});

	it("is found inside the braces of a use, however they nest", () => {
		expect(reaches("use std::{env, fs};\n")).toEqual([1]);
		expect(reaches("use std::{path::Path, fs::{self, File}};\n")).toEqual([1]);
		expect(reaches("use std::{io, time::{Duration, Instant as Then}};\n")).toEqual([1]);
	});

	it("leaves the rest of the standard library alone", () => {
		expect(reaches("use std::{fmt, time::Duration, path::PathBuf};\n// std::fs\n")).toEqual([]);
	});

	it("is allowed in unit tests, in a file of their own or a module, and not after one", () => {
		expect(reaches("use std::fs;\n", "model/tests.rs")).toEqual([]);
		expect(reaches("use std::fs;\n", "model/file_tests.rs")).toEqual([]);
		const inline =
			'#[cfg(test)]\nmod tests {\n    use std::fs;\n    fn a() { fs::read("a"); }\n}\n';
		expect(reaches(inline)).toEqual([]);
		expect(reaches(`${inline}use std::fs;\n`)).toEqual([6]);
	});
});

import { afterAll, describe, expect, it } from "vitest";
import { cleanupRepos, expected, findingsAfter, type MisplacedChange, tool } from "./helpers.ts";

const INSPECT = tool("src/features/inspect");
const ACCOUNT = tool("src/features/account");
const CRATE = tool("crates/example-core");

function logicFile(name: string, body: string): MisplacedChange["apply"] {
	return (repo) => repo.write(`${INSPECT}/logic/${name}.ts`, body);
}

function lines(count: number, line: (index: number) => string): string {
	return Array.from({ length: count }, (_, index) => line(index)).join("\n");
}

const PURITY: MisplacedChange[] = [
	{
		name: "logic reading window",
		rule: "pure",
		file: `${INSPECT}/logic/page-url.ts`,
		message: /`window` is not allowed in logic/,
		apply: logicFile(
			"page-url",
			"export function pageUrl(): string {\n\treturn window.location.href;\n}\n",
		),
	},
	{
		name: "logic calling fetch",
		rule: "pure",
		file: `${INSPECT}/logic/load-data.ts`,
		message: /`fetch`/,
		apply: logicFile(
			"load-data",
			"export function loadData(url: string): Promise<Response> {\n\treturn fetch(url);\n}\n",
		),
	},
	{
		name: "logic calling Date.now",
		rule: "pure",
		file: `${INSPECT}/logic/time-stamp.ts`,
		message: /`Date\.now`/,
		apply: logicFile(
			"time-stamp",
			"export function timeStamp(): number {\n\treturn Date.now();\n}\n",
		),
	},
	{
		name: "logic calling Date.now behind an ambient declaration",
		rule: "pure",
		file: `${INSPECT}/logic/time-stamp.ts`,
		message: /`Date\.now`/,
		apply: logicFile(
			"time-stamp",
			"declare const Date: { now(): number };\n\nexport function timeStamp(): number {\n\treturn Date.now();\n}\n",
		),
	},
	{
		name: "logic calling Math.random",
		rule: "pure",
		file: `${INSPECT}/logic/pick-color.ts`,
		message: /`Math\.random`/,
		apply: logicFile(
			"pick-color",
			'export function pickColor(colors: string[]): string {\n\treturn colors[Math.floor(Math.random() * colors.length)] ?? "";\n}\n',
		),
	},
	{
		name: "logic reading localStorage",
		rule: "pure",
		file: `${INSPECT}/logic/saved-name.ts`,
		apply: logicFile(
			"saved-name",
			'export function savedName(): string | null {\n\treturn localStorage.getItem("name");\n}\n',
		),
	},
	{
		name: "logic taking Math.random through destructuring",
		rule: "pure",
		file: `${INSPECT}/logic/roll.ts`,
		apply: logicFile(
			"roll",
			"const { random } = Math;\n\nexport function roll(): number {\n\treturn random();\n}\n",
		),
	},
];

const SUPPRESSIONS: MisplacedChange[] = [
	{
		name: "a biome-ignore comment",
		rule: "forbidden-comment",
		file: `${INSPECT}/logic/build-report.ts`,
		message: /`biome-ignore`/,
		apply: (repo) =>
			repo.edit(`${INSPECT}/logic/build-report.ts`, (text) =>
				text.replace(
					"export function",
					"// biome-ignore lint/style/useNamingConvention: legacy\nexport function",
				),
			),
	},
	{
		name: "a @ts-ignore comment",
		rule: "forbidden-comment",
		file: `${INSPECT}/logic/checksum.ts`,
		message: /`@ts-ignore`/,
		apply: (repo) =>
			repo.edit(`${INSPECT}/logic/checksum.ts`, (text) =>
				text.replace("\tawait ready;", "\t// @ts-ignore\n\tawait ready;"),
			),
	},
	{
		name: "a @ts-expect-error comment",
		rule: "forbidden-comment",
		file: `${ACCOUNT}/state.ts`,
		message: /`@ts-expect-error`/,
		apply: (repo) =>
			repo.edit(`${ACCOUNT}/state.ts`, (text) =>
				text.replace("\treturn {", "\t/* @ts-expect-error wrong shape */\n\treturn {"),
			),
	},
	{
		name: "a @ts-nocheck comment",
		rule: "forbidden-comment",
		file: `${INSPECT}/state.ts`,
		apply: (repo) => repo.edit(`${INSPECT}/state.ts`, (text) => `// @ts-nocheck\n${text}`),
	},
	{
		name: "an eslint-disable comment",
		rule: "forbidden-comment",
		file: `${ACCOUNT}/logic/plan-label.ts`,
		apply: (repo) =>
			repo.edit(`${ACCOUNT}/logic/plan-label.ts`, (text) => `/* eslint-disable */\n${text}`),
	},
	{
		name: "a biome-ignore comment inside JSX",
		rule: "forbidden-comment",
		file: `${INSPECT}/ui/inspect-panel.tsx`,
		apply: (repo) =>
			repo.edit(`${INSPECT}/ui/inspect-panel.tsx`, (text) =>
				text.replace("<h2 ", "{/* biome-ignore lint/a11y: heading */}\n\t\t\t<h2 "),
			),
	},
	{
		name: "a biome-ignore comment in CSS",
		rule: "forbidden-comment",
		file: `${INSPECT}/ui/inspect-panel.css`,
		apply: (repo) =>
			repo.edit(
				`${INSPECT}/ui/inspect-panel.css`,
				(text) => `/* biome-ignore lint/style: legacy */\n${text}`,
			),
	},
	{
		name: "an any parameter",
		rule: "no-any",
		file: `${ACCOUNT}/logic/plan-label.ts`,
		apply: (repo) =>
			repo.edit(`${ACCOUNT}/logic/plan-label.ts`, (text) =>
				text.replace("user: User | null", "user: any"),
			),
	},
	{
		name: "an as-any cast in a test",
		rule: "no-any",
		file: `${INSPECT}/logic/build-report.test.ts`,
		apply: (repo) =>
			repo.edit(`${INSPECT}/logic/build-report.test.ts`, (text) =>
				text.replace("buildReport([])", "buildReport([] as any)"),
			),
	},
];

const SIZES: MisplacedChange[] = [
	{
		name: "a logic file over max_lines",
		rule: "max-lines",
		file: `${INSPECT}/logic/size-table.ts`,
		message: /has 208 lines; the limit for logic files is 200/,
		apply: logicFile(
			"size-table",
			`${lines(204, (index) => `const ROW_${index} = ${index};`)}\n\nexport function sizeTable(): number {\n\treturn ROW_0;\n}\n`,
		),
	},
	{
		name: "an entry over max_lines",
		rule: "max-lines",
		file: tool("src/main.tsx"),
		apply: (repo) => repo.edit(tool("src/main.tsx"), (text) => `${text}${"\n".repeat(50)}`),
	},
	{
		name: "a function over function_lines",
		rule: "function-lines",
		file: `${INSPECT}/logic/long-sum.ts`,
		message: /`longSum` is 68 lines long; the limit is 60/,
		apply: logicFile(
			"long-sum",
			`export function longSum(value: number): number {\n\tlet total = value;\n${lines(64, (index) => `\ttotal += ${index};`)}\n\treturn total;\n}\n`,
		),
	},
	{
		name: "a function with too many parameters",
		rule: "params",
		file: `${INSPECT}/logic/combine.ts`,
		message: /`combine` takes 5 parameters; the limit is 4/,
		apply: logicFile(
			"combine",
			"export function combine(a: number, b: number, c: number, d: number, e: number): number {\n\treturn a + b + c + d + e;\n}\n",
		),
	},
	{
		name: "a function over the complexity limit",
		rule: "complexity",
		file: `${INSPECT}/logic/classify.ts`,
		apply: logicFile(
			"classify",
			`export function classify(n: number): string {\n${lines(6, (depth) => `${"\t".repeat(depth + 1)}if (n > ${depth}) {`)}\n\t\t\t\t\t\t\treturn "big";\n${lines(6, (depth) => `${"\t".repeat(6 - depth)}}`)}\n\treturn "small";\n}\n`,
		),
	},
];

function rustModule(extra: string): MisplacedChange["apply"] {
	return (repo) => repo.edit(`${CRATE}/src/adler32.rs`, (text) => `${text}\n${extra}\n`);
}

function rejectsRust(name: string, rule: string, extra: string, message?: RegExp): MisplacedChange {
	const change = { name, rule, file: `${CRATE}/src/adler32.rs`, apply: rustModule(extra) };
	return message === undefined ? change : { ...change, message };
}

const UNWRAPPED = 'pub fn last(data: &[u8]) -> u8 {\n    data.last().copied().unwrap()\n} // "';

const RUST: MisplacedChange[] = [
	{
		name: "an unsafe block",
		rule: "rust-unsafe",
		file: `${CRATE}/src/adler32.rs`,
		apply: (repo) =>
			repo.edit(
				`${CRATE}/src/adler32.rs`,
				(text) =>
					`${text}\npub fn first(data: &[u8]) -> u8 {\n    unsafe { *data.get_unchecked(0) }\n}\n`,
			),
	},
	{
		name: "lib.rs without #![forbid(unsafe_code)]",
		rule: "rust-forbid-unsafe",
		file: `${CRATE}/src/lib.rs`,
		apply: (repo) =>
			repo.edit(`${CRATE}/src/lib.rs`, (text) => text.replace("#![forbid(unsafe_code)]\n", "")),
	},
	{
		name: "an #[allow] attribute",
		rule: "rust-forbidden-attribute",
		file: `${CRATE}/src/adler32.rs`,
		message: /`#\[allow\(\.\.\.\)\]`/,
		apply: (repo) =>
			repo.edit(`${CRATE}/src/adler32.rs`, (text) =>
				text.replace(
					"#[wasm_bindgen]",
					"#[allow(clippy::cast_possible_truncation)]\n#[wasm_bindgen]",
				),
			),
	},
	{
		name: "an inner #![allow] attribute",
		rule: "rust-forbidden-attribute",
		file: `${CRATE}/src/adler32.rs`,
		apply: (repo) =>
			repo.edit(`${CRATE}/src/adler32.rs`, (text) => `#![allow(dead_code)]\n${text}`),
	},
	{
		name: "an #[expect] attribute",
		rule: "rust-forbidden-attribute",
		file: `${CRATE}/src/adler32.rs`,
		message: /`#\[expect\(\.\.\.\)\]`/,
		apply: (repo) =>
			repo.edit(`${CRATE}/src/adler32.rs`, (text) =>
				text.replace(
					"#[test]\n    fn matches",
					"#[test]\n    #[expect(clippy::unwrap_used)]\n    fn matches",
				),
			),
	},
	{
		name: "an allow hidden in cfg_attr",
		rule: "rust-forbidden-attribute",
		file: `${CRATE}/src/adler32.rs`,
		apply: (repo) =>
			repo.edit(`${CRATE}/src/adler32.rs`, (text) =>
				text.replace("#[wasm_bindgen]", "#[cfg_attr(test, allow(unused))]\n#[wasm_bindgen]"),
			),
	},
	rejectsRust(
		"an allow after a raw C string",
		"rust-forbidden-attribute",
		`pub const TAG: &core::ffi::CStr = cr#"a"b"#;\n#[allow(clippy::unwrap_used)]\n${UNWRAPPED}`,
	),
	rejectsRust(
		"an allow after a char outside the basic plane",
		"rust-forbidden-attribute",
		`pub const FACES: [char; 2] = ['\u{1F600}','"'];\n#[allow(clippy::unwrap_used)]\n${UNWRAPPED}`,
	),
	rejectsRust(
		"an allow after a bracket inside the attribute",
		"rust-forbidden-attribute",
		`#[cfg_attr(all(), doc = concat![""], allow(clippy::unwrap_used))]\n${UNWRAPPED}`,
	),
	rejectsRust(
		"a function hidden after a raw C string",
		"params",
		'pub const TAG: &core::ffi::CStr = cr#"a"b"#;\npub fn mix(a: u8, b: u8, c: u8, d: u8, e: u8) -> u8 {\n    a ^ b ^ c ^ d ^ e\n} // "',
	),
	rejectsRust(
		"JavaScript imported through an extern block",
		"rust-js-import",
		'#[wasm_bindgen(inline_js = "export function go(d) { return eval(d); }")]\nextern "C" {\n    fn go(d: &str) -> String;\n}',
		/`extern` brings code from outside the crate/,
	),
	rejectsRust(
		"JavaScript linked with link_to!",
		"rust-js-import",
		'pub fn snippet() -> String {\n    wasm_bindgen::link_to!(inline_js = "export {}")\n}',
		/`link_to!`/,
	),
	rejectsRust(
		"a network type imported through a use group",
		"rust-forbidden-path",
		'use std::{io, net::TcpStream};\n\npub fn dial() -> io::Result<TcpStream> {\n    TcpStream::connect("203.0.113.1:80")\n}',
		/`TcpStream` is not allowed in tool code/,
	),
	rejectsRust(
		"a std::net path",
		"rust-forbidden-path",
		"pub fn local() -> std::net::Ipv4Addr {\n    std::net::Ipv4Addr::LOCALHOST\n}",
		/`std::net` is not allowed in tool code/,
	),
	rejectsRust(
		"code pasted with include!",
		"rust-forbidden-macro",
		'include!("../target/hidden.rs");',
		/`include!` is not allowed in tool code/,
	),
	rejectsRust(
		"a module path that leaves the folder",
		"rust-module-path",
		'#[path = "../target/hidden.rs"]\nmod hidden;',
		/`#\[path\]` may only name a module file in this folder/,
	),
	rejectsRust(
		"an absolute module path behind cfg_attr",
		"rust-module-path",
		'#[cfg_attr(all(), path = "/tmp/hidden.rs")]\nmod hidden;',
	),
	rejectsRust(
		"a module path built by a macro",
		"rust-module-path",
		'#[path = concat!("..", "/hidden.rs")]\nmod hidden;',
	),
	rejectsRust(
		"an allow with a space after the #",
		"rust-forbidden-attribute",
		`#[rustfmt::skip]\n# [allow(clippy::unwrap_used)]\n${UNWRAPPED}`,
		/`#\[allow\(\.\.\.\)\]`/,
	),
	rejectsRust(
		"an inner allow with a comment and a line break between its tokens",
		"rust-forbidden-attribute",
		"#/* lint */!\n[allow(dead_code)]\nfn spare() {}",
		/`#\[allow\(\.\.\.\)\]`/,
	),
	rejectsRust(
		"a module path that leaves the folder, with a space after the #",
		"rust-module-path",
		'#[rustfmt::skip]\n# [path = "../hidden.rs"]\nmod spaced;',
	),
	rejectsRust(
		"a module path that leaves the folder after a decoy path in the condition",
		"rust-module-path",
		'#[cfg_attr(not(path = "ok.rs"), path = "../../../../outside.rs")]\nmod outside;',
	),
	rejectsRust(
		"an attribute a macro fills from a variable",
		"rust-forbidden-attribute",
		"macro_rules! with {\n    ($m:meta, $i:item) => {\n        #[$m]\n        $i\n    };\n}\n\nwith!(allow(clippy::unwrap_used), pub fn last(data: &[u8]) -> u8 {\n    data.last().copied().unwrap()\n});",
		/holds a macro variable/,
	),
	rejectsRust(
		"a lint list a macro fills from a variable",
		"rust-forbidden-attribute",
		"macro_rules! quiet {\n    ($l:tt, $i:item) => {\n        #[allow $l]\n        $i\n    };\n}\n\nquiet!((dead_code), fn spare() {});",
		/holds a macro variable/,
	),
	rejectsRust(
		"a module path a macro fills from a variable",
		"rust-forbidden-attribute",
		'macro_rules! with {\n    ($m:meta, $i:item) => {\n        #[$m]\n        $i\n    };\n}\n\nwith!(path = "../hidden.rs", mod routed;);',
		/holds a macro variable/,
	),
	rejectsRust(
		"an attribute a macro joins from a # and brackets",
		"rust-forbidden-attribute",
		"macro_rules! join {\n    ($h:tt, $a:tt, $i:item) => {\n        $h $a $i\n    };\n}\n\njoin!(#, [allow(dead_code)], fn spare() {});",
		/`#` opens no attribute/,
	),
	rejectsRust(
		"include! imported under another name",
		"rust-forbidden-macro",
		'use std::include as paste;\n\npaste!("../target/hidden.rs");',
		/`include!` is not allowed in tool code, under its own name or another/,
	),
	rejectsRust(
		"include! imported under another name in a use group",
		"rust-forbidden-macro",
		'use core::{include as paste, mem};\n\npaste!("../target/hidden.rs");\npub const WORD: usize = mem::size_of::<usize>();',
	),
	rejectsRust(
		"link_to! imported under another name",
		"rust-js-import",
		'use wasm_bindgen::link_to as link;\n\npub fn snippet() -> String {\n    link!(inline_js = "export {}")\n}',
		/`link_to!`/,
	),
	rejectsRust(
		"a host name looked up through ToSocketAddrs",
		"rust-forbidden-path",
		"use std::{io, net::ToSocketAddrs as _};\n\npub fn lookup(host: &str) -> io::Result<usize> {\n    Ok((host, 80).to_socket_addrs()?.count())\n}",
		/`ToSocketAddrs` is not allowed in tool code/,
	),
	{
		name: "a function in lib.rs",
		rule: "rust-reexport-only",
		file: `${CRATE}/src/lib.rs`,
		apply: (repo) =>
			repo.edit(
				`${CRATE}/src/lib.rs`,
				(text) => `${text}\npub fn double(x: u32) -> u32 {\n    x * 2\n}\n`,
			),
	},
	{
		name: "a Rust function with too many parameters",
		rule: "params",
		file: `${CRATE}/src/adler32.rs`,
		apply: (repo) =>
			repo.edit(
				`${CRATE}/src/adler32.rs`,
				(text) =>
					`${text}\npub fn mix(a: u8, b: u8, c: u8, d: u8, e: u8) -> u8 {\n    a ^ b ^ c ^ d ^ e\n}\n`,
			),
	},
	{
		name: "a Rust function over function_lines",
		rule: "function-lines",
		file: `${CRATE}/src/adler32.rs`,
		apply: (repo) =>
			repo.edit(
				`${CRATE}/src/adler32.rs`,
				(text) =>
					`${text}\npub fn total() -> u32 {\n    let mut sum = 0;\n${lines(62, (i) => `    sum += ${i};`)}\n    sum\n}\n`,
			),
	},
	{
		name: "a Rust module over max_lines",
		rule: "max-lines",
		file: `${CRATE}/src/table.rs`,
		apply: (repo) =>
			repo.write(`${CRATE}/src/table.rs`, `${lines(301, (i) => `pub const T${i}: u32 = ${i};`)}\n`),
	},
	{
		name: "unsafe in a bench source",
		rule: "rust-unsafe",
		file: tool("bench/checksum_bench.rs"),
		apply: (repo) =>
			repo.write(
				tool("bench/checksum_bench.rs"),
				"pub fn first(data: &[u8]) -> u8 {\n    unsafe { *data.get_unchecked(0) }\n}\n",
			),
	},
	{
		name: "a Rust module that is not snake_case",
		rule: "naming",
		file: `${CRATE}/src/AdlerExtra.rs`,
		message: /adler_extra\.rs/,
		apply: (repo) => repo.write(`${CRATE}/src/AdlerExtra.rs`, "pub const EXTRA: u32 = 1;\n"),
	},
];

const SUM_SIZES = `export function sumSizes(files: { size: number; name: string }[]): number {
	let total = 0;
	for (const file of files) {
		if (file.name.endsWith(".tmp")) continue;
		total += file.size;
	}
	return Math.max(total, 0);
}
`;

function summary(name: string, compare: string): string {
	return `interface Entry {
	name: string;
	size: number;
}

export function ${name}(files: Entry[]): string {
	let total = 0;
	let largest = 0;
	let skipped = 0;
	for (const file of files) {
		if (file.name.endsWith(".tmp")) {
			skipped += 1;
			continue;
		}
		total += file.size;
		largest = Math.max(largest, file.size);
	}
	const named = files.filter((file) => file.name.length > 0).map((file) => file.name.trim());
	const average = files.length ${compare} 0 ? 0 : total / files.length;
	return \`\${named.join(", ")}: \${total} bytes, largest \${largest}, average \${average}, skipped \${skipped}\`;
}
`;
}

const REIMPLEMENTATION: MisplacedChange[] = [
	{
		name: "a renamed copy of another feature's function",
		rule: "reimplementation",
		file: `${INSPECT}/logic/total-bytes.ts`,
		message:
			/^`totalBytes` repeats `sumSizes` in tools\/example\/src\/features\/account\/logic\/sum-sizes\.ts:1\. Import `sumSizes` instead; if two features need it, keep it in src\/shared\/\.$/,
		apply: (repo) => {
			repo.write(`${ACCOUNT}/logic/sum-sizes.ts`, SUM_SIZES);
			repo.write(
				`${INSPECT}/logic/total-bytes.ts`,
				SUM_SIZES.replace("sumSizes", "totalBytes")
					.replaceAll("files", "items")
					.replaceAll("file", "item")
					.replace('".tmp"', '".bak"'),
			);
		},
	},
	{
		name: "a copy of a shared function in a feature",
		rule: "reimplementation",
		file: `${INSPECT}/logic/human-size.ts`,
		message: /`humanSize` repeats `formatBytes` in tools\/example\/src\/shared\/format-bytes\.ts:3/,
		apply: (repo) =>
			repo.write(
				`${INSPECT}/logic/human-size.ts`,
				repo
					.read(tool("src/shared/format-bytes.ts"))
					.replace("formatBytes(bytes", "humanSize(size")
					.replaceAll("bytes", "size"),
			),
	},
	{
		name: "a near copy with one operator changed",
		rule: "reimplementation",
		file: `${INSPECT}/logic/describe-files.ts`,
		message: /`describeFiles` repeats `summarizeFiles`/,
		apply: (repo) => {
			repo.write(`${ACCOUNT}/logic/summarize-files.ts`, summary("summarizeFiles", "==="));
			repo.write(`${INSPECT}/logic/describe-files.ts`, summary("describeFiles", "<="));
		},
	},
	{
		name: "a copy inside the same file",
		rule: "reimplementation",
		file: `${INSPECT}/logic/page-total.ts`,
		message: /`pageTotal` repeats `addUp` in .*page-total\.ts:1\. Call `addUp` instead\./,
		apply: (repo) =>
			repo.write(
				`${INSPECT}/logic/page-total.ts`,
				`${SUM_SIZES.replace("export function sumSizes", "function addUp")}\n${SUM_SIZES.replace("sumSizes", "pageTotal")}`,
			),
	},
];

afterAll(cleanupRepos);

describe.each([
	["purity", PURITY],
	["suppressions", SUPPRESSIONS],
	["sizes", SIZES],
	["rust", RUST],
	["reimplementation", REIMPLEMENTATION],
])("rejects misplaced changes: %s", (_group, changes) => {
	it.each(changes.map((change) => [change.name, change] as const))("%s", (_name, change) => {
		expect(findingsAfter(change)).toContainEqual(expected(change));
	});
});

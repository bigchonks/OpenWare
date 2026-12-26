import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { MUTANT, type Mutant, REACH } from "./backend.ts";
import { blamed, native } from "./native.ts";
import { ROOT } from "./tree.ts";

// Every kind of bug, nested in one another, with the shapes that are easy to break: letters longer
// than a byte before a bug, a cast beside a comparison, conditions that name a value, the lowest
// number of a type, code that never compiles with its bug, and parts no bug belongs in. It ends
// with any bug on.
const SAMPLE = `//! Größe — of pages.
use egui::Ui;

const LIMITS: [i64; 2] = [-1, 10];

#[derive(Clone, Debug, Default)]
pub struct Page { pub width: i64, pub tag: Option<String> }

pub fn draws(_: &mut Ui) -> i64 { 1 + 2 }
const fn fixed(a: i64) -> i64 { a + 1 }
#[cfg(target_arch = "wasm32")]
fn elsewhere() -> i64 { 1 + 2 }

fn size(page: Option<&Page>, scale: i64, seen: &mut Vec<i64>) -> i64 {
    let Some(page) = page else { return LIMITS[0]; };
    let wide = page.width > 5 && !(page.width >= LIMITS[1]) || scale < 0;
    let mut total = page.width * scale - 1;
    if wide { total += 3; } else { total -= 2; }
    for i in 0..3 {
        if i % 2 == 0 || total > 100 || i == scale { continue; }
        total = total / 2 + i;
    }
    seen.push(total);
    let first;
    if total as usize >= seen.len() { first = 1; } else { first = 2; }
    total + first
}

fn named(page: &Page, open: bool) -> String {
    let word = page.tag.clone().unwrap_or("häufig".to_string());
    let last: char = page.tag.as_deref().and_then(|tag| tag.chars().last()).unwrap_or_default();
    word + if open { "!" } else { "?" } + &last.to_string()
}

fn halved(value: f64) -> Result<f64, String> {
    if value < 0.0 { return Err(format!("{value} is too small, by {}", 0.0 - value)); }
    Ok((value / 2.0).min(4.0).clamp(-1.0, 3.5) as f64)
}

fn kept(a: &i64) -> &i64 { let least = &5; if a < least { a } else { least } }

fn lowest() -> i8 { -128 }

fn word(page: &Page) -> &'static str {
    match page.width {
        4 => "four",
        n if n > 9 => "many",
        _ => "some",
    }
}

pub fn run() -> String {
    let tagged = Page { width: 4, tag: Some("x".into()) };
    let pages = vec![Page { width: 4 + 4, ..Page::default() }, tagged, Page { width: 12, tag: None }];
    let mut seen = vec![0; 2 - 1];
    let sizes: Vec<i64> = pages.iter().map(|page| size(Some(page), 2, &mut seen)).collect();
    let mut sum = 0;
    sizes.iter().for_each(|each| sum += each);
    if let Some(page) = pages.first() && page.width > 7 && sum != 1 { sum -= fixed(sum) / 3; }
    let names: Vec<String> = pages.iter().map(|page| named(page, true) + word(page)).collect();
    let halves: Vec<_> = [-1.0, 3.0, 40.0].into_iter().map(halved).collect();
    let none = size(None, 1, &mut seen);
    format!("{sizes:?} {seen:?} {sum} {names:?} {halves:?} {none} {} {}", kept(&4) + kept(&6), lowest())
}

#[cfg(test)]
mod tests { fn one() -> i64 { 1 + 2 } }
`;

const FILES = {
	"Cargo.toml":
		'[package]\nname = "sizes"\nedition = "2024"\n\n[workspace]\n\n[dependencies.egui]\npath = "egui"\n',
	"egui/Cargo.toml": '[package]\nname = "egui"\nedition = "2024"\n',
	"egui/src/lib.rs": "pub struct Ui;\n",
	"src/lib.rs":
		'pub mod app;\npub mod model { pub mod sample; }\n#[cfg(target_arch = "wasm32")]\nmod page;\n',
	"src/app/mod.rs": "pub fn shown() -> i64 { 1 + 2 }\n",
	"src/model/sample.rs": SAMPLE,
	"src/bin/headless.rs": 'fn main() { println!("{}", sizes::model::sample::run()); }\n',
};

// Built where Cargo keeps its other output, so that a second run is quick.
const folder = join(ROOT, "target/mutation-test");
const place = { tree: join(folder, "tree"), state: join(folder, "state"), tool: "tools/sizes" };
const SLOW = 600_000;
const runs = process.platform !== "win32" && spawnSync("cargo", ["--version"]).status === 0;

/** Puts the sample as its author wrote it into the tree. */
function placeSample(): void {
	for (const [name, text] of Object.entries(FILES)) {
		const path = join(place.tree, place.tool, name);
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, text);
	}
}

/** What the headless binary prints, or that it panicked. */
function ran(env: Record<string, string> = {}): string {
	const { OPENWARE_HEADLESS = "" } = native.environment(place);
	const { status, stdout } = spawnSync(OPENWARE_HEADLESS, { env, encoding: "utf8" });
	return status === 0 ? stdout.trim() : "panicked";
}

/** What `run` gives in a real edit of the sample for each bug: all of them in one program. */
function edited(bugs: readonly Mutant[]): string[] {
	const source = Buffer.from(SAMPLE.replace("use egui::Ui;", "struct Ui;   "));
	const modules = bugs.map(({ id, start, end, text }) => {
		const by = text === "" ? "{}" : `(${text})`;
		return `mod bug${id} {\n${source.subarray(0, start)}${by}${source.subarray(end)}}\n`;
	});
	const names = bugs.map(({ id }) => `bug${id}::run`).join(", ");
	const main = `fn main() {
	for run in [${names}] {
		println!("{}", std::panic::catch_unwind(run).unwrap_or("panicked".into()));
	}
}`;
	const file = join(folder, "edits.rs");
	writeFileSync(file, `${modules.join("").replaceAll("//! ", "// ")}${main}`);
	const flags = ["--edition=2024", "--cap-lints=allow", "-o", join(folder, "edits"), file];
	execFileSync("rustc", flags, { cwd: ROOT });
	const { stdout } = spawnSync(join(folder, "edits"), { encoding: "utf8" });
	return stdout.split("\n");
}

describe.skipIf(!runs)("a native tool with its bugs behind switches", () => {
	let unbroken: string;
	let bugs: Mutant[];

	beforeAll(async () => {
		rmSync(place.tree, { recursive: true, force: true });
		placeSample();
		for (const file of ["tests/mutation/rust", "tests/mutation/switch", ".cargo/config.toml"]) {
			cpSync(join(ROOT, file), join(place.tree, file), { recursive: true });
		}
		mkdirSync(place.state, { recursive: true });
		await native.build(place);
		unbroken = ran();
		placeSample();
		bugs = await native.instrument(place);
	}, SLOW);

	it("does what the tool does while no bug is on, and says which switches it passes", () => {
		expect(unbroken).toContain("four");
		expect(ran()).toBe(unbroken);
		const reach = join(place.state, "reach.txt");
		rmSync(reach, { force: true });
		expect(ran({ [REACH]: reach })).toBe(unbroken);
		const reached = readFileSync(reach, "utf8").trim().split("\n");
		expect(new Set(reached).size).toBe(reached.length);
		expect(reached.length).toBeGreaterThan(bugs.length * 0.8);
	});

	it(
		"does what a real edit of the source does with a bug on",
		() => {
			expect(bugs.length).toBeGreaterThan(90);
			const real = edited(bugs);
			const noticed = bugs.filter(({ id, original, text }, index) => {
				expect(ran({ [MUTANT]: String(id) }), `${original} -> ${text}`).toBe(real[index]);
				return real[index] !== unbroken;
			});
			expect(noticed.length).toBeGreaterThan(70);
		},
		SLOW,
	);

	it("leaves out what does not compile, and code no session runs", () => {
		const changes = bugs.map(({ original, text }) => `${original} -> ${text}`);
		expect(changes).toContain("page.width > 5 -> page.width >= 5");
		expect(changes).toContain("total as usize >= seen.len() -> (total as usize) < seen.len()");
		expect(changes).toContain("sum += each -> ()");
		expect(changes).toContain("n > 9 -> true");
		const inSource = (code: string) => SAMPLE.slice(0, SAMPLE.indexOf(code)).split("\n").length;
		const lines = new Set(bugs.map(({ line }) => line));
		for (const code of [
			"const LIMITS",
			"pub fn draws",
			"const fn fixed",
			"fn elsewhere",
			"fn one",
		]) {
			expect(lines).not.toContain(inSource(code));
		}
		expect(new Set(bugs.map(({ file }) => file))).toEqual(
			new Set(["tools/sizes/src/model/sample.rs"]),
		);
	});
});

it("tells which bug a compiler's error is about", () => {
	const places = [
		{ id: 1, all: [0, 100], own: [10, 20] },
		{ id: 2, all: [30, 60], own: [35, 40] },
		{ id: 3, all: [45, 55], own: [46, 48] },
		{ id: 4, all: [70, 80], own: [72, 72] },
	] satisfies Parameters<typeof blamed>[0];
	expect(blamed(places, [12, 14])).toEqual([1]);
	expect(blamed(places, [50, 52])).toEqual([3]);
	expect(blamed(places, [28, 90])).toEqual([2, 4]);
	expect(blamed(places, [61, 63])).toEqual([1]);
	expect(blamed(places, [100, 110])).toEqual([]);
});

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, expect, test } from "vitest";
import list from "../../packages/tool-sdk/src/languages.json" with { type: "json" };
import { catalogProblems, fixedTextProblems, report, translationProblems } from "./languages.ts";

/** A template with a fixed word in it, as the scan quotes it. */
const TEMPLATE = ["`$", "{count()} files`"].join("");

const made: string[] = [];
afterEach(() => {
	for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A tool's folder holding `files`, by path. */
function tool(files: Record<string, string>): string {
	const dir = mkdtempSync(join(tmpdir(), "languages-"));
	made.push(dir);
	for (const [path, text] of Object.entries(files)) {
		mkdirSync(dirname(join(dir, path)), { recursive: true });
		writeFileSync(join(dir, path), text);
	}
	return dir;
}

const SAMPLE: Record<string, string> = {
	cyrillic: "Отменить",
	arabic: "تراجع",
	devanagari: "पूर्ववत",
	thai: "เลิกทำ",
	han: "撤销",
	japanese: "元に戻す",
	hangul: "실행 취소",
};

/** Catalogs for every language: `en` as given, the others from `other`. */
function catalogs(
	en: Record<string, unknown>,
	other: (code: string, script: string) => Record<string, unknown>,
): Record<string, string> {
	const each = list.languages.map(({ code, script }) => [
		`locales/${code}.json`,
		JSON.stringify(code === "en" ? en : other(code, script)),
	]);
	return Object.fromEntries(each);
}

const EN = {
	"edit.undo": "Undo",
	"file.saved": "Saved {name}",
	"tracks.count": { one: "{count} track", other: "{count} tracks" },
	"edit.redo": "Redo",
	"edit.cut": "Cut",
	"format.wav": "WAV",
};
const translated = (code: string, script: string) => ({
	"edit.undo": SAMPLE[script] ?? `Undo (${code})`,
	"edit.redo": SAMPLE[script] ?? `Redo (${code})`,
	"edit.cut": SAMPLE[script] ?? `Cut (${code})`,
	"file.saved": `${SAMPLE[script] ?? code} {name}`,
	"tracks.count": { other: `{count} ${SAMPLE[script] ?? code}` },
	"format.wav": "WAV",
});

test("complete catalogs that are translations have no problems", () => {
	const dir = tool(catalogs(EN, translated));
	expect(catalogProblems(dir)).toEqual([]);
	expect(translationProblems(dir)).toEqual([]);
});

test("a missing language, key, form or place is a problem, as is one the source lacks", () => {
	const files = catalogs(EN, translated);
	delete files["locales/ja.json"];
	files["locales/de.json"] = JSON.stringify({
		"edit.undo": "",
		"file.saved": "Gespeichert",
		extra: "x",
	});
	files["locales/fr.json"] = JSON.stringify({
		...translated("fr", "latin"),
		"tracks.count": { one: "{count}" },
	});
	files["locales/tlh.json"] = "{}";
	files["locales/ko.json"] = "[";
	const problems = catalogProblems(tool(files)).join("\n");
	expect(problems).toContain("locales/ja.json: the file is missing");
	expect(problems).toContain("edit.undo is empty");
	expect(problems).toContain("file.saved must keep the places {name}");
	expect(problems).toContain("tracks.count is missing");
	expect(problems).toContain("locales/de.json: not in the source: extra");
	expect(problems).toContain('tracks.count has no "other" form');
	expect(problems).toContain("not one of the suite's languages: tlh.json");
	expect(problems).toContain("locales/ko.json: it is not JSON");
	expect(catalogProblems(tool({}))).toEqual(["locales/en.json: the file is missing"]);
});

test("a catalog that copies the source, or is not in its language's script, is no translation", () => {
	const copied = tool(catalogs(EN, () => EN));
	const problems = translationProblems(copied).join("\n");
	expect(problems).toContain("locales/de.json: 6 of 6 texts are the source's text unchanged");
	expect(problems).toContain("locales/ja.json: 6 of 6 texts have no japanese letter");
	expect(report([], "Translate them.")).toBe("");
	expect(report(["a", "b"], "Translate them.")).toBe("2 problems. Translate them.\na\nb");
});

test("fixed text in a browser tool's interface is found, and text from the catalog is not", () => {
	const dir = tool({
		"src/app/frame.tsx": `export function Frame(props) {
	return (
		<main aria-label="Editor" class="frame" data-kind="Main view">
			<h1>{t("tool.name")}</h1>
			<p>Shows every capability.</p>
			<button title={props.busy ? "Please wait" : t("edit.undo")} onClick={() => run("edit.undo")}>
				{t("edit.undo")} {count()} 12 &mdash;
			</button>
			<span>{\`\${count()} files\`}</span>
		</main>
	);
}
`,
		"src/features/a/ui/panel.test.tsx": "<p>Words in a test</p>;",
		"src/features/a/state.ts": 'export const label = "Not interface";',
	});
	expect(fixedTextProblems(dir)).toEqual([
		'src/app/frame.tsx:3: "Editor"',
		"src/app/frame.tsx:5: Shows every capability.",
		'src/app/frame.tsx:6: "Please wait"',
		`src/app/frame.tsx:9: ${TEMPLATE}`,
	]);
});

test("fixed text in a native tool's interface is found, outside comments, tests and keys", () => {
	const dir = tool({
		"Cargo.toml": "",
		"src/app/menu.rs": `fn menus(ui: &mut Ui, form: &mut Form) {
    // ui::button(ui, "In a comment")
    ui::menu(ui, &t("menu.file"), |ui| {
        if ui::menu_item(ui, "Export Audio", None).clicked() { run("file.export"); }
    });
    ui::icon_button(ui, icons::PLAY, "Play", None);
    form.number(ui::Number::new("Threshold", &mut value, 0.0..=1.0));
    form.dropdown("Format", &FORMATS, chosen);
    ui.label("Ready").on_hover_text(t("status.ready"));
    Panel::top("menu bar").show(ui, |ui| {});
}
#[cfg(test)]
mod tests { fn shows() { ui::button(ui, "Only in a test"); } }
`,
		"src/model/project.rs": 'fn name() { ui::button(ui, "Not interface"); }',
	});
	expect(fixedTextProblems(dir)).toEqual([
		'src/app/menu.rs:4: "Export Audio"',
		'src/app/menu.rs:6: "Play"',
		'src/app/menu.rs:7: "Threshold"',
		'src/app/menu.rs:8: "Format"',
		'src/app/menu.rs:9: "Ready"',
	]);
});

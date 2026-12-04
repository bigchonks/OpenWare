import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

// The bug's test reads the tool's source, as the headless binary has no interface to ask. A native
// tool builds its interface from Openware's controls (packages/native-sdk/README.md, Controls),
// so its own source names none of egui's: this lists every line that still does, with the
// control of openware_native::ui that takes its place.

const SOURCE = "tools/audio-editor-native/src";

/** egui's controls and looks, by type, and what a tool uses in their place. */
const TYPES: Record<string, string> = {
	Button:
		"ui::button, primary_button, danger_button, toggle_button, icon_button, small_icon_button",
	Checkbox: "ui::checkbox",
	RadioButton: "ui::radio",
	ComboBox: "ui::dropdown",
	Slider: "ui::Slider",
	DragValue: "ui::Number",
	TextEdit: "ui::text_field or ui::TextField",
	Modal: "ui::dialog or ui::message_dialog",
	Window: "ui::window",
	MenuBar: "ui::menu_bar",
	MenuButton: "ui::menu or ui::icon_menu",
	SubMenuButton: "ui::submenu",
	ProgressBar: "ui::progress",
	Visuals: "ui::install, which sets the look, and ui::color for a colour",
	FontDefinitions: "ui::install, which sets the fonts",
};

/** egui's methods that add a control or set the look, and what a tool calls in their place. */
const METHODS: Record<string, string> = {
	button: "ui::button",
	small_button: "ui::button or ui::small_icon_button",
	radio: "ui::radio",
	radio_value: "ui::radio",
	selectable_label: "ui::list, ui::tabs or ui::toggle_button",
	selectable_value: "ui::list, ui::tabs or ui::toggle_button",
	toggle_value: "ui::toggle_button",
	menu_button: "ui::menu",
	text_edit_singleline: "ui::text_field",
	text_edit_multiline: "ui::text_field",
	set_visuals: "ui::install",
	set_visuals_of: "ui::install",
	set_fonts: "ui::install",
};

function rustFiles(folder: string): string[] {
	return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
		const path = join(folder, entry.name);
		if (entry.isDirectory()) return rustFiles(path);
		return entry.name.endsWith(".rs") ? [path] : [];
	});
}

/** The source with its comments and the contents of its strings blanked, line breaks kept. */
function code(source: string): string {
	const blank = (text: string) => text.replace(/[^\n]/g, " ");
	return source.replace(
		/\/\/[^\n]*|\/\*[\s\S]*?\*\/|r(#*)"[\s\S]*?"\1|"(?:\\[\s\S]|[^"\\])*"/g,
		(found) => (found.startsWith("/") ? blank(found) : `"${blank(found).slice(2)}"`),
	);
}

type Found = [index: number, what: string];

/** Each `use` of egui that names one of its controls, or everything egui has. */
function imports(text: string): Found[] {
	return [...text.matchAll(/\buse\s+[^;]*\begui\b[^;]*;/g)].flatMap((use) => {
		const named = Object.entries(TYPES)
			.filter(([name]) => new RegExp(`\\b${name}\\b`).test(use[0]))
			.map(([name, instead]): Found => [use.index, `imports egui's ${name}: use ${instead}`]);
		const all: Found[] = /::\*/.test(use[0])
			? [[use.index, "imports all of egui: name what is used"]]
			: [];
		return [...all, ...named];
	});
}

/** Each control of egui's named by its path where it is used, such as egui::Window::new. */
function paths(text: string): Found[] {
	return [...text.matchAll(/\b(?:egui|menu|widgets|containers)::(\w+)/g)].flatMap((path) => {
		const instead = TYPES[path[1] ?? ""];
		const inUse = /\buse\s[^;]*$/.test(text.slice(0, path.index));
		return instead && !inUse ? [[path.index, `names egui's ${path[1]}: use ${instead}`]] : [];
	});
}

/** Each call of a method of egui's that adds a control or sets the look. */
function calls(text: string): Found[] {
	const methods = [...text.matchAll(/\.\s*(\w+)\s*\(/g)].flatMap((call): Found[] => {
		const instead = METHODS[call[1] ?? ""];
		return instead ? [[call.index, `calls egui's ${call[1]}: use ${instead}`]] : [];
	});
	// egui's checkbox takes its value first; the form's, which is Openware's, takes its name.
	const checkboxes = [...text.matchAll(/\.\s*checkbox\s*\(\s*&mut\b/g)].map(
		(call): Found => [call.index, "calls egui's checkbox: use ui::checkbox"],
	);
	return [...methods, ...checkboxes];
}

/** What `text`, one file's code, still takes from egui, each with the line it is on. */
function own(text: string): { line: number; what: string }[] {
	return [...imports(text), ...paths(text), ...calls(text)]
		.sort(([a], [b]) => a - b)
		.map(([index, what]) => ({ line: text.slice(0, index).split("\n").length, what }));
}

test("audio.workspace.bug-own-controls", () => {
	const files = rustFiles(SOURCE);
	const sources = files.map((file) => readFileSync(file, "utf8"));
	const left = files.flatMap((file, index) =>
		own(code(sources[index] ?? "")).map(({ line, what }) => `${file}:${line} ${what}`),
	);
	const shown = left.slice(0, 40).join("\n");
	const more = left.length > 40 ? `\nand ${left.length - 40} more` : "";
	expect(left.length, `Controls of the tool's own, not Openware's:\n${shown}${more}`).toBe(0);
	const all = sources.join("\n");
	expect(all, "openware_native::ui::install sets the colours, sizes and fonts").toMatch(
		/\bui::install\s*\(|\bui::\{[^}]*\binstall\b/,
	);
	expect(
		all,
		"the theme's tokens come from ui::color and ui::size, not the theme file",
	).not.toMatch(/theme\.json/);
	expect(all, "the icons are openware_native::icons").toMatch(/\bicons::[A-Z]|\bicons::\{/);
});

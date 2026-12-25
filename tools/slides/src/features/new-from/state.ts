import type { Openware } from "@openware/tool-sdk";
import type { HeadlessFile } from "@openware/tool-sdk/headless";
import { choice, numberFrom } from "../../model/arguments.ts";
import { BUILT_IN_THEMES, type BuiltInTheme, OPENWARE } from "../../model/built-in-themes.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { commandDialog } from "../../model/command-dialog.ts";
import { asPresentation, titleSlidePackage } from "../../model/new-presentation.ts";
import { type OfficePackage, readPart, withPart } from "../../model/package.ts";
import { type DrawnSlide, readPresentation } from "../../model/presentation.ts";
import type { Session } from "../../model/session.ts";
import { readPresentationFile, startPresentation } from "../../model/start-presentation.ts";
import { textBody, withTextBody } from "../../model/text-body.ts";
import { replaceText } from "../../model/text-edit.ts";
import { VARIANTS, type Variant } from "../../model/theme-variant.ts";
import { askingSession, mayReplace } from "../../model/unsaved-changes.ts";
import { replaceElement, type XmlElement } from "../../model/xml.ts";
import { t } from "../../text.ts";

export type ThemeName = BuiltInTheme["name"];

/** The built-in themes by name, in the order that the Themes list shows them. */
export const THEME_NAMES: readonly ThemeName[] = BUILT_IN_THEMES.map(({ name }) => name);

/** The files that Browse offers. */
const TEMPLATES = [".potx", ".pptx"];

function themeNamed(name: ThemeName): BuiltInTheme {
	return BUILT_IN_THEMES.find((theme) => theme.name === name) ?? OPENWARE;
}

/** The variant that a command is given, or the theme itself when it is left out. */
function givenVariant(args: Arguments): Variant {
	if (args.variant === undefined) return 1;
	const number = numberFrom(args, "variant", { least: 1, most: VARIANTS.length });
	return VARIANTS.find((variant) => variant === number) ?? 1;
}

function startFromTheme(args: Arguments): void {
	const name = choice(args, "theme", { choices: THEME_NAMES, usual: OPENWARE.name });
	const variant = givenVariant(args);
	if (mayReplace(args)) startPresentation(titleSlidePackage(themeNamed(name), variant));
}

/** The first file that the argument files holds. Throws when there is none. */
function givenTemplate({ files }: Arguments): HeadlessFile {
	const [file]: readonly (Partial<HeadlessFile> | null)[] = Array.isArray(files) ? files : [];
	const { name, bytes } = file ?? {};
	if (typeof name === "string" && bytes instanceof Uint8Array) return { name, bytes };
	throw new Error(t("problem.no-template"));
}

function startFromTemplate(args: Arguments): void {
	// Read before asking about unsaved changes, as nothing replaces them when the file is no presentation.
	const pack = asPresentation(readPresentationFile(givenTemplate(args)));
	if (mayReplace(args)) startPresentation(pack);
}

export const commands: Commands = {
	"file.new-from-theme": { run: startFromTheme },
	"file.new-from-template": { run: startFromTemplate },
};

/** The New Presentation dialog. */
export const newFromDialog = commandDialog();

/** What the New Presentation dialog works with. */
interface Host {
	readonly openware: Openware;
	readonly session: Session;
}

/** Does what the dialog's Create button does: starts a new presentation in a theme, after asking about unsaved changes. */
export function createFromTheme(
	session: Session,
	chosen: { readonly theme: ThemeName; readonly variant: Variant },
): void {
	void newFromDialog.run(askingSession(session), "file.new-from-theme", { ...chosen });
}

/** Does what the dialog's Browse button does: asks for a template and starts a new presentation from it. */
export async function browseTemplates({ openware, session }: Host): Promise<void> {
	const [file] = await openware.files.open({ accept: TEMPLATES }).catch(() => []);
	if (file === undefined) return;
	const files = [{ name: file.name, bytes: new Uint8Array(file.data) }];
	await newFromDialog.run(askingSession(session), "file.new-from-template", { files });
}

/** A placeholder with `typed` in it, formatted as its layout says. */
function filled(placeholder: XmlElement, typed: string): XmlElement {
	const place = { start: 0, end: 0, format: undefined, slideNumber: 1 };
	const { body } = replaceText(textBody(placeholder), { ...place, typed });
	return withTextBody(placeholder, body);
}

/** The package with `texts` in the placeholders of its slide, in order. */
function withTexts(
	pack: OfficePackage,
	slide: DrawnSlide,
	texts: readonly string[],
): OfficePackage {
	const root = slide.objects.reduce(
		(before, { source }, index) =>
			replaceElement(before, source, filled(source, texts[index] ?? "")),
		readPart(pack, slide.path),
	);
	return withPart(pack, slide.path, root);
}

/** A Title Slide in a variant of a theme, titled with the theme's name, as the dialog's lists show it. */
export function sampleSlide(name: ThemeName, variant: Variant): DrawnSlide | undefined {
	const pack = titleSlidePackage(themeNamed(name), variant);
	const [slide] = readPresentation(pack).slides;
	if (slide === undefined) return undefined;
	const texts = [t(`theme.${name}`), t("new-from.sample-subtitle")];
	return readPresentation(withTexts(pack, slide, texts)).slides[0];
}

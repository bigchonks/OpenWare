import type { Openware } from "@openware/tool-sdk";
import type { HeadlessFile, HeadlessSession } from "@openware/tool-sdk/headless";
import { addPicture } from "../../model/add-picture.ts";
import { changePictures, type PictureChange } from "../../model/change-pictures.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { applyEdit, currentDocument, isReadOnly } from "../../model/document.ts";
import type { Drawing } from "../../model/drawing.ts";
import { filesArgument } from "../../model/file-arguments.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { fittedSize, naturalSize, originalSize } from "../../model/original-size.ts";
import { PICTURE_FILES } from "../../model/picture-file.ts";
import { picturesPlaced, takesNoPicture } from "../../model/placed-pictures.ts";
import { plainPicture, uncroppedPicture, withImage } from "../../model/plain-picture.ts";
import { type ReadyPicture, readyPicture } from "../../model/ready-picture.ts";
import type { SelectedObject } from "../../model/selected-objects.ts";
import { selectedPictures } from "../../model/selected-pictures.ts";
import { MOST_POINTS, sizedElement } from "../../model/size-objects.ts";
import { currentLayout } from "../../model/state.ts";
import { withWholeBackground } from "../../model/without-background.ts";
import type { XmlElement } from "../../model/xml.ts";
import { t } from "../../text.ts";

const INSERT = "insert.pictures";
const CHANGE = "picture.change";
const RESET = "picture.reset";
const RESET_SIZE = "picture.reset-size";

/** The files that Openware offers to choose pictures from. */
const CHOSEN_FILES = [...PICTURE_FILES, ".webp"];

/** The largest size that an object can have, in points. */
const LARGEST = { width: MOST_POINTS, height: MOST_POINTS };

const WHOLE = { across: 1, down: 1 };

function chosenPictures(): SelectedObject[] {
	return selectedPictures(currentLayout());
}

/** Whether pictures are selected, which the Picture menu shows for. */
export function isPictureSelected(): boolean {
	return chosenPictures().length > 0;
}

// Inserting

/** Puts pictures where the selection is, as one step of Undo. */
function insertAll(pictures: readonly ReadyPicture[]): void {
	const change = picturesPlaced(pictures);
	if (change === undefined) return;
	applyEdit({ ...change, name: t("pictures.insert"), repeat: () => insertAll(pictures) });
}

/** The files that a command was given, one at least. */
function chosenFiles(args: Arguments): [HeadlessFile, ...HeadlessFile[]] {
	const [first, ...others] = filesArgument(args);
	if (first === undefined) throw new Error(t("problem.choose-picture"));
	return [first, ...others];
}

async function insert(args: Arguments): Promise<void> {
	const pictures: ReadyPicture[] = [];
	// One after another, as large ones take much memory while they are read.
	for (const file of chosenFiles(args)) pictures.push(await readyPicture(file));
	insertAll(pictures);
}

// Changing

/** The element that draws a picture, in another size and turned as `look` has it. */
function resized(
	own: XmlElement,
	{ drawing }: SelectedObject,
	look: Pick<Drawing, "width" | "height"> & Partial<Drawing>,
): XmlElement {
	const size = { ...drawing, relativeWidth: undefined, relativeHeight: undefined, ...look };
	return sizedElement(own, { drawing, size });
}

/** Shows another image in the one selected picture, as large as fits its frame. */
function showImage(image: ReadyPicture): void {
	const [picture, ...others] = chosenPictures();
	if (isReadOnly() || picture === undefined || others.length > 0) return;
	const { part } = picture.placed.anchored.paragraph.story;
	const { pack, blip } = addPicture(currentDocument().pack, part, image);
	const size = fittedSize(naturalSize(image), picture.drawing);
	const change: PictureChange = (own, each) => resized(withImage(own, blip), each, size);
	changePictures(t("pictures.change"), { pack, change }, () => showImage(image));
}

async function change(args: Arguments): Promise<void> {
	const [file] = chosenFiles(args);
	showImage(await readyPicture(file));
}

function takesNoReset(): boolean {
	return isReadOnly() || !isPictureSelected();
}

function reset(): void {
	if (takesNoReset()) return;
	const { pack } = currentDocument();
	const change: PictureChange = (own, { drawing }) =>
		plainPicture(withWholeBackground(own, drawing));
	changePictures(t("pictures.reset"), { pack, change }, reset);
}

/** Resets the selected pictures and shows each whole, upright and at its file's size, or in the size it has where Press cannot read that. */
function resetSize(): void {
	if (takesNoReset()) return;
	const { pack } = currentDocument();
	const change: PictureChange = (own, picture) => {
		const { drawing } = picture;
		const original = originalSize(pack, { ...drawing, uncropped: WHOLE }) ?? drawing;
		const upright = { rotation: 0, flipH: false, flipV: false };
		const look = { ...upright, ...fittedSize(original, LARGEST, 1) };
		const whole = plainPicture(withWholeBackground(own, drawing));
		return resized(uncroppedPicture(whole), picture, look);
	};
	changePictures(t("pictures.reset-size"), { pack, change }, resetSize);
}

export const commands: Commands = {
	[INSERT]: { run: insert, disabled: takesNoPicture },
	[CHANGE]: {
		run: change,
		disabled: () => isReadOnly() || chosenPictures().length !== 1,
	},
	[RESET]: { run: reset, disabled: takesNoReset },
	[RESET_SIZE]: { run: resetSize, disabled: takesNoReset },
};

// The menus

/** What the interface's picture actions work with. */
interface PictureHost {
	readonly openware: Openware;
	readonly session: HeadlessSession;
}

/** Asks Openware for pictures and runs a command with them, unless the user chooses none. */
async function runWithFiles(
	{ openware, session }: PictureHost,
	command: string,
	multiple: boolean,
): Promise<void> {
	const chosen = await openware.files.open({ accept: CHOSEN_FILES, multiple }).catch(() => []);
	if (chosen.length === 0) return;
	const files = chosen.map(({ name, data }) => ({ name, bytes: new Uint8Array(data) }));
	await runCommand(session, command, { files });
}

/** An item for what Press cannot do yet. */
function unavailable(label: string): MenuAction {
	return { label, disabled: true };
}

/** The items of other features that a right-click on a picture offers among its own. */
interface OtherActions {
	readonly order: readonly MenuAction[];
	readonly link: readonly MenuAction[];
	readonly wrap: readonly MenuAction[];
	readonly altText: readonly MenuAction[];
	readonly size: readonly MenuAction[];
	/** Opens the Format Picture pane. */
	readonly format: MenuAction;
}

/** The items of other features that the Picture menu offers among its own. */
interface MenuActions {
	readonly removeBackground: MenuAction;
	/** What changes how a picture looks. */
	readonly adjusting: Readonly<Record<"corrections" | "colour" | "transparency", MenuAction>>;
	readonly crop: MenuAction;
	readonly size: MenuAction;
	readonly format: MenuAction;
}

/** The actions for pictures: of the Insert menu and toolbar, of the Picture menu, and of a right-click on a picture. */
export function pictureActions(host: PictureHost, state: CommandState) {
	const { plain } = commandActions(host.session, state);
	const choosing = (command: string, label: string, multiple: boolean): MenuAction => ({
		...plain(command, label),
		run: () => void runWithFiles(host, command, multiple),
	});
	const changeImage = choosing(CHANGE, t("pictures.change"), false);
	const resetting: MenuAction = {
		label: t("pictures.reset"),
		disabled: state.disabled.includes(RESET),
		submenu: [plain(RESET, t("pictures.reset")), plain(RESET_SIZE, t("pictures.reset-size"))],
	};
	const menu = ({ removeBackground, adjusting, crop, size, format }: MenuActions): MenuAction[] => [
		...[removeBackground, adjusting.corrections, adjusting.colour],
		...[unavailable(t("pictures.artistic")), adjusting.transparency],
		unavailable(t("pictures.compress")),
		...[changeImage, resetting],
		...[t("pictures.styles"), t("pictures.border"), t("pictures.effects")].map(unavailable),
		...[unavailable(t("pictures.layout")), crop, size, format],
	];
	const context = ({ order, link, wrap, altText, size, format }: OtherActions): MenuAction[] => [
		...[changeImage, unavailable(t("pictures.group")), ...order, ...link],
		...[unavailable(t("pictures.caption")), ...wrap],
		...[unavailable(t("pictures.borders")), ...altText, ...size, format],
	];
	return {
		insert: choosing(INSERT, t("pictures.menu"), true),
		button: choosing(INSERT, t("pictures.insert"), true),
		menu,
		context,
	};
}

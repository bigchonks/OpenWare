import type { Openware } from "@openware/tool-sdk";
import type { HeadlessFile, HeadlessSession } from "@openware/tool-sdk/headless";
import { addPicture } from "../../model/add-picture.ts";
import { changeParagraphs } from "../../model/change-paragraphs.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { applyEdit, currentDocument, isReadOnly, selection } from "../../model/document.ts";
import type { Drawing } from "../../model/drawing.ts";
import { filesArgument } from "../../model/file-arguments.ts";
import { fitGroups } from "../../model/fit-groups.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { fittedSize, naturalSize, originalSize } from "../../model/original-size.ts";
import type { OfficePackage } from "../../model/package.ts";
import { PICTURE_FILES } from "../../model/picture-file.ts";
import { picturesPlaced, takesNoPicture } from "../../model/placed-pictures.ts";
import { plainPicture, uncroppedPicture, withImage } from "../../model/plain-picture.ts";
import { type ReadyPicture, readyPicture } from "../../model/ready-picture.ts";
import { isInside, type SelectedObject, selectedObjects } from "../../model/selected-objects.ts";
import { MOST_POINTS, sizedElement } from "../../model/size-objects.ts";
import { currentLayout } from "../../model/state.ts";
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

function selectedPictures(): SelectedObject[] {
	return selectedObjects(currentLayout()).filter(({ drawing }) => drawing.kind === "picture");
}

/** Whether pictures are selected, which the Picture menu shows for. */
export function isPictureSelected(): boolean {
	return selectedPictures().length > 0;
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

/** How a command changes the element that draws a selected picture. */
type PictureChange = (own: XmlElement, picture: SelectedObject) => XmlElement;

/** Changes the selected pictures in `pack`, the document's package with what they show next, as one step of Undo. */
function changeSelected(
	name: string,
	{ pack, change }: { pack: OfficePackage; change: PictureChange },
	repeat: () => void,
): void {
	const layout = currentLayout();
	const pictures = selectedPictures();
	const changes = pictures.map((picture) => {
		const { element } = picture.drawing;
		const { story } = picture.placed.anchored.paragraph;
		return [{ element, story }, (own: XmlElement) => change(own, picture)] as const;
	});
	if (changes.length === 0) return;
	const changed = fitGroups(
		layout,
		changeParagraphs({ pack }, new Map(changes)),
		pictures.filter(isInside).map(({ placed }) => placed),
	);
	applyEdit({ name, pack: changed, selection: selection(), repeat });
}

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
	const [picture, ...others] = selectedPictures();
	if (isReadOnly() || picture === undefined || others.length > 0) return;
	const { part } = picture.placed.anchored.paragraph.story;
	const { pack, blip } = addPicture(currentDocument().pack, part, image);
	const size = fittedSize(naturalSize(image), picture.drawing);
	const change: PictureChange = (own, each) => resized(withImage(own, blip), each, size);
	changeSelected(t("pictures.change"), { pack, change }, () => showImage(image));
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
	changeSelected(t("pictures.reset"), { pack, change: plainPicture }, reset);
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
		return resized(uncroppedPicture(plainPicture(own)), picture, look);
	};
	changeSelected(t("pictures.reset-size"), { pack, change }, resetSize);
}

export const commands: Commands = {
	[INSERT]: { run: insert, disabled: takesNoPicture },
	[CHANGE]: {
		run: change,
		disabled: () => isReadOnly() || selectedPictures().length !== 1,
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
	const format = unavailable(t("pictures.format"));
	const menu = (size: MenuAction): MenuAction[] => [
		...[t("pictures.remove-background"), t("pictures.corrections"), t("pictures.colour")].map(
			unavailable,
		),
		...[t("pictures.artistic"), t("pictures.transparency"), t("pictures.compress")].map(
			unavailable,
		),
		...[changeImage, resetting],
		...[t("pictures.styles"), t("pictures.border"), t("pictures.effects")].map(unavailable),
		...[t("pictures.layout"), t("pictures.crop")].map(unavailable),
		...[size, format],
	];
	const context = ({ order, link, wrap, altText, size }: OtherActions): MenuAction[] => [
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

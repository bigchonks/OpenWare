import { childElements, childrenNamed, withChildren, type XmlElement } from "./xml.ts";

/** The formatting properties in force, by their elements' names, such as w:jc or w:sz. */
export type Properties = ReadonlyMap<string, XmlElement>;

const NONE: Properties = new Map();

/** The order the schema gives the children of w:pPr. */
const PARAGRAPH_ORDER =
	"pStyle keepNext keepLines pageBreakBefore framePr widowControl numPr suppressLineNumbers pBdr shd tabs suppressAutoHyphens kinsoku wordWrap overflowPunct topLinePunct autoSpaceDE autoSpaceDN bidi adjustRightInd snapToGrid spacing ind contextualSpacing mirrorIndents suppressOverlap jc textDirection textAlignment textboxTightWrap outlineLvl divId cnfStyle rPr sectPr pPrChange".split(
		" ",
	);

/** The formatting of text that Word 2010 added, in its order. */
const WORD_2010_ORDER =
	"w14:glow w14:shadow w14:reflection w14:textOutline w14:textFill w14:scene3d w14:props3d w14:ligatures w14:numForm w14:numSpacing w14:stylisticSets w14:cntxtAlts".split(
		" ",
	);

/** The order the schema gives the children of w:rPr, those that Word 2010 added after the others. */
const TEXT_ORDER = [
	..."ins del moveFrom moveTo rStyle rFonts b bCs i iCs caps smallCaps strike dstrike outline shadow emboss imprint noProof snapToGrid vanish webHidden color spacing w kern position sz szCs highlight u effect bdr shd fitText vertAlign rtl cs em lang eastAsianLayout specVanish oMath".split(
		" ",
	),
	...WORD_2010_ORDER,
	"rPrChange",
];

/** The order the schema gives the children of w:sectPr. */
const SECTION_ORDER =
	"headerReference footerReference footnotePr endnotePr type pgSz pgMar paperSrc pgBorders lnNumType pgNumType cols formProt vAlign noEndnote titlePg textDirection bidi rtlGutter docGrid printerSettings sectPrChange".split(
		" ",
	);

/** The order the schema gives the children of w:tcPr. */
const CELL_ORDER =
	"cnfStyle tcW gridSpan hMerge vMerge tcBorders shd noWrap tcMar textDirection tcFitText vAlign hideMark headers cellIns cellDel cellMerge tcPrChange".split(
		" ",
	);

/** The order the schema gives the children of w:tblPr. */
const TABLE_ORDER =
	"tblStyle tblpPr tblOverlap bidiVisual tblStyleRowBandSize tblStyleColBandSize tblW jc tblCellSpacing tblInd tblBorders shd tblLayout tblCellMar tblLook tblCaption tblDescription tblPrChange".split(
		" ",
	);

/** An order for the children of w:trPr, of which the schema has only the last three after the others. */
const ROW_ORDER =
	"cnfStyle divId gridBefore gridAfter wBefore wAfter cantSplit trHeight tblHeader tblCellSpacing jc hidden ins del trPrChange".split(
		" ",
	);

/** The order the schema gives the children of w:lvl, mc:AlternateContent being a w:numFmt that older programs do not know. */
const LEVEL_ORDER =
	"start numFmt mc:AlternateContent lvlRestart pStyle isLgl suff lvlText lvlPicBulletId legacy lvlJc pPr rPr".split(
		" ",
	);

/** The order the schema gives the children of w:style. */
const STYLE_ORDER =
	"name aliases basedOn next link autoRedefine hidden uiPriority semiHidden unhideWhenUsed qFormat locked personal personalCompose personalReply rsid pPr rPr tblPr trPr tcPr tblStylePr".split(
		" ",
	);

/** The order the schema gives the children of w:settings. */
const SETTINGS_ORDER = [
	"writeProtection view zoom removePersonalInformation removeDateAndTime doNotDisplayPageBoundaries displayBackgroundShape printPostScriptOverText printFractionalCharacterWidth printFormsData embedTrueTypeFonts embedSystemFonts saveSubsetFonts saveFormsData mirrorMargins alignBordersAndEdges",
	"bordersDoNotSurroundHeader bordersDoNotSurroundFooter gutterAtTop hideSpellingErrors hideGrammaticalErrors activeWritingStyle proofState formsDesign attachedTemplate linkStyles stylePaneFormatFilter stylePaneSortMethod documentType mailMerge revisionView trackRevisions doNotTrackMoves doNotTrackFormatting",
	"documentProtection autoFormatOverride styleLockTheme styleLockQFSet defaultTabStop autoHyphenation consecutiveHyphenLimit hyphenationZone doNotHyphenateCaps showEnvelope summaryLength clickAndTypeStyle defaultTableStyle evenAndOddHeaders bookFoldRevPrinting bookFoldPrinting bookFoldPrintingSheets",
	"drawingGridHorizontalSpacing drawingGridVerticalSpacing displayHorizontalDrawingGridEvery displayVerticalDrawingGridEvery doNotUseMarginsForDrawingGridOrigin drawingGridHorizontalOrigin drawingGridVerticalOrigin doNotShadeFormData noPunctuationKerning characterSpacingControl printTwoOnOne",
	"strictFirstAndLastChars noLineBreaksAfter noLineBreaksBefore savePreviewPicture doNotValidateAgainstSchema saveInvalidXml ignoreMixedContent alwaysShowPlaceholderText doNotDemarcateInvalidXml saveXmlDataOnly useXSLTWhenSaving saveThroughXslt showXMLTags alwaysMergeEmptyNamespace updateFields",
	"hdrShapeDefaults footnotePr endnotePr compat docVars rsids mathPr attachedSchema themeFontLang clrSchemeMapping doNotIncludeSubdocsInStats doNotAutoCompressPictures forceUpgrade captions readModeInkLockDown smartTagType schemaLibrary shapeDefaults doNotEmbedSmartTags decimalSymbol listSeparator",
].flatMap((names) => names.split(" "));

/** The order of the children of each element that properties are set in, by its name. */
const ORDERS: Readonly<Record<string, readonly string[]>> = {
	"w:pPr": PARAGRAPH_ORDER,
	"w:rPr": TEXT_ORDER,
	"w:sectPr": SECTION_ORDER,
	"w:tcPr": CELL_ORDER,
	"w:tblPr": TABLE_ORDER,
	"w:trPr": ROW_ORDER,
	"w:lvl": LEVEL_ORDER,
	"w:style": STYLE_ORDER,
	"w:settings": SETTINGS_ORDER,
};

/** The properties whose attributes a later layer changes one by one. */
const MERGED = new Set(["w:rFonts", "w:ind", "w:spacing", "w:lang"]);

/** The attributes that set the same thing, so that a later layer's takes the place of an earlier one's. */
const REPLACED: Readonly<Record<string, readonly string[]>> = {
	"w:ascii": ["w:asciiTheme"],
	"w:asciiTheme": ["w:ascii"],
	"w:hAnsi": ["w:hAnsiTheme"],
	"w:hAnsiTheme": ["w:hAnsi"],
	"w:hanging": ["w:firstLine"],
	"w:firstLine": ["w:hanging"],
	"w:left": ["w:start"],
	"w:start": ["w:left"],
	"w:right": ["w:end"],
	"w:end": ["w:right"],
};

/** The properties that a paragraph's and a character style's together turn off again. */
const TOGGLES = ["w:b", "w:i", "w:caps", "w:smallCaps", "w:strike", "w:dstrike", "w:vanish"];

/** The properties an element such as a w:pPr or w:rPr holds. */
export function propertiesOf(holder: XmlElement | undefined): Properties {
	if (holder === undefined) return NONE;
	return new Map(childElements(holder).map((each) => [each.name, each]));
}

/** Whether a property that is on or off is on. */
export function isOn(property: XmlElement | undefined): boolean {
	if (property === undefined) return false;
	return !["0", "false", "off", "none"].includes(property.attributes["w:val"] ?? "1");
}

/** The tab stops of two layers, a later one in place of the earlier one at its position. A stop that is cleared stays as such, for the layers below. */
function mergeTabs(before: XmlElement, after: XmlElement): XmlElement {
	const set = childrenNamed(after, "w:tab");
	const replaced = new Set(set.map((tab) => tab.attributes["w:pos"]));
	const kept = childrenNamed(before, "w:tab").filter(
		(tab) => !replaced.has(tab.attributes["w:pos"]),
	);
	return withChildren(after, [...kept, ...set]);
}

function merge(before: XmlElement | undefined, after: XmlElement): XmlElement {
	if (before === undefined) return after;
	if (after.name === "w:tabs") return mergeTabs(before, after);
	if (!MERGED.has(after.name)) return after;
	const replaced = new Set(Object.keys(after.attributes).flatMap((name) => REPLACED[name] ?? []));
	const kept = Object.entries(before.attributes).filter(([name]) => !replaced.has(name));
	return { ...after, attributes: { ...Object.fromEntries(kept), ...after.attributes } };
}

/** Layers of properties put together, the last one strongest. */
export function layered(...layers: readonly Properties[]): Properties {
	const together = new Map<string, XmlElement>();
	for (const layer of layers) {
		for (const [name, property] of layer) together.set(name, merge(together.get(name), property));
	}
	return together;
}

/** A paragraph's character properties with those of a character style on them: what both turn on is off. */
export function toggled(paragraph: Properties, character: Properties): Properties {
	const both = TOGGLES.filter((name) => isOn(paragraph.get(name)) && isOn(character.get(name)));
	const off = both.map((name) => {
		const property: XmlElement = { name, attributes: { "w:val": "0" }, children: [] };
		return [name, property] as const;
	});
	return new Map([...layered(paragraph, character), ...off]);
}

/** An element that holds properties, such as a w:pPr, with `property` in place of the one of its name, where the schema has it. */
export function withProperty(holder: XmlElement, property: XmlElement): XmlElement {
	const order = ORDERS[holder.name] ?? PARAGRAPH_ORDER;
	/** What the order does not name comes last. */
	const place = (each: XmlElement) => {
		const at = order.indexOf(each.name.replace(/^[wm]:/, ""));
		return at < 0 ? order.length : at;
	};
	const others = childElements(holder).filter((each) => each.name !== property.name);
	const after = others.findIndex((each) => place(each) > place(property));
	const at = after < 0 ? others.length : after;
	return withChildren(holder, [...others.slice(0, at), property, ...others.slice(at)]);
}

/** An element that holds properties, such as a w:pPr, with those named alone. */
export function withOnly(holder: XmlElement, names: readonly string[]): XmlElement {
	return withChildren(
		holder,
		childElements(holder).filter((each) => names.includes(each.name)),
	);
}

/** An element that holds properties, such as a w:pPr, without those named. */
export function withoutProperties(holder: XmlElement, ...names: readonly string[]): XmlElement {
	return withChildren(
		holder,
		childElements(holder).filter((each) => !names.includes(each.name)),
	);
}

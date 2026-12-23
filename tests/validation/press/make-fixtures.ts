import { copyFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { png, zip } from "../../harness/office/binary.ts";
import { tag } from "../../harness/office/package.ts";
import { HARBOR, TEAL, themeFile } from "../../harness/office/theme.ts";
import { chapters, FOX, REPORT, SHAPES, shapes } from "./document.ts";
import type { DocSpec } from "./docx-spec.ts";
import { writeDocx } from "./docx-write.ts";

// Makes the Press fixtures of product/fixtures/press/ that the spec's header describes:
//   node tests/validation/press/make-fixtures.ts
// One is made with another tool from what this writes, in a Python environment of its own:
//   locked.docx  fox.docx encrypted with the password openware, as the desktop editor encrypts
//                (msoffcrypto-tool: OOXMLFile(fox).encrypt("openware", out))
// photo.jpg is the Slides one, a 1600 x 1200 grey ramp, which that folder's make-fixtures.ts explains.

const OUT = fileURLToPath(new URL("../../../product/fixtures/press/", import.meta.url));
const SLIDES = fileURLToPath(new URL("../../../product/fixtures/slides/", import.meta.url));

const save = (name: string, content: Uint8Array | string) => writeFileSync(OUT + name, content);
const document = (name: string, spec: DocSpec) => save(name, writeDocx(spec));

document("fox.docx", FOX);
document("report.docx", REPORT);

// Each chapter's two paragraphs, about 65 words each; harbour stands once in every first one.
const CHAPTERS: readonly (readonly [string, string])[] = [
	[
		"The town grew up around a small harbour where fishing boats came in with the morning tide. Its streets are narrow and steep, and most of the houses were built of the same grey stone. A market has been held in the square every Friday since the first bridge was finished, and people still walk in from the villages nearby to buy bread, cheese and flowers.",
		"In winter the wind comes from the north and the ferries stop for days at a time. The schools stay open, the bakery starts before five, and neighbours look in on each other after dark. Visitors who arrive in these months often say that they learn more about the place in one quiet week than others do in a whole summer.",
	],
	[
		"Work on the new harbour wall started in the spring and took three years. The engineers first measured the depth of the water at forty points and drew a map of the sea bed. They found soft sand in the east and hard rock in the south, so the wall was given two kinds of footing, and the plans were changed twice before the first stones were laid.",
		"Every stone was cut inland and brought down by rail at night. A crew of thirty set them in place while the water was low, which left them about four hours each day. The foreman kept a diary of the weather, the men and the tools, and it is still the best account of how the work was done.",
	],
	[
		"Today the harbour is used by sailing clubs, by two ferry lines and by the boats that look after the wind farm. The old customs house holds a museum with models of ships, photographs and a room about the sea bed. Guides take groups along the wall twice a day, and a small lift makes the upper path open to everybody.",
		"The museum counts its visitors by hour and by month. Most come in the early afternoon, and more than half of them stay for longer than they had planned. The staff use these numbers to decide when to open the second desk, when to bake, and how many guides they need on a holiday or on a day of rain.",
	],
	[
		"Three things shape the plans for the harbour in the next ten years. The first is the height of the sea, which is measured every hour and sent to a station inland. The second is the number of ferries, which has grown a little each summer. The third is money, since a wall that stands in salt water is never finished.",
		"The council asked four offices for a drawing and showed them in the library for a month. People could leave a note beside each one, and more than nine hundred did. The drawing that was chosen keeps the old steps, adds a row of trees along the road, and moves the car park behind the station.",
	],
	[
		"What the harbour teaches is mostly patience. Good work near the sea is slow, it is planned around the tide, and it has to be looked after once it is done. The people who built the wall knew that they would not see how long it lasted, and they wrote down what they had learned so that others could go on from there.",
		"The last page of the diary lists the tools that were left in the shed, the names of the crew and the date of the next inspection. It ends with a short line about the weather, which was dry and clear, and with the hope that whoever reads it next will add a page of their own.",
	],
];
document(
	"long.docx",
	chapters(
		CHAPTERS.map(([first, second], index) => [
			`Chapter ${index + 1}`,
			`Section ${index + 1}.1`,
			first,
			second,
		]),
	),
);

const photo = png(400, 300, (x) => (x < 200 ? "#FF0000" : "#0000FF"));
document("picture.docx", {
	blocks: [
		"Picture below.",
		{
			text: [
				{
					object: {
						...{ name: "Picture 1", width: 300, height: 225 },
						picture: { name: "photo.png", bytes: photo },
					},
				},
			],
		},
		"Picture above.",
	],
});
document("shapes.docx", shapes("Shapes", SHAPES));
const chart = { categories: ["Q1", "Q2", "Q3", "Q4"], series: "Revenue", values: [10, 20, 30, 40] };
document("chart.docx", {
	blocks: [{ text: [{ object: { name: "Chart 1", width: 432, height: 252, chart } }] }],
});

document("review.docx", {
	blocks: [
		{
			text: [
				"The ",
				{ text: "very ", inserted: "Sam" },
				"quick ",
				{ text: "brown", comment: 1 },
				" ",
				{ text: "fox", bold: true, formatted: "Ana" },
				" jumps over the ",
				{ text: "lazy ", deleted: "Sam" },
				{ text: "dog", comment: 2 },
				".",
			],
		},
	],
	comments: [
		{ author: "Sam", text: "Check this word" },
		{
			...{ author: "Ana", text: "Which dog?", resolved: true },
			replies: [{ author: "Sam", text: "Ours" }],
		},
	],
});
document("changed.docx", {
	blocks: [
		...REPORT.blocks.slice(0, 2),
		"The fast brown fox jumps over the lazy dog.",
		...REPORT.blocks.slice(3, 9),
		...REPORT.blocks.slice(10),
		"Regards",
	],
});
document("extra.docx", {
	blocks: [
		{
			text: [
				{ text: "The", bookmark: "Start" },
				" quick brown ",
				{ text: "fox", comment: 1 },
				" jumps over the ",
				{ text: "lazy", hidden: true },
				" dog.",
			],
		},
	],
	page: { header: "Draft" },
	comments: [{ author: "Sam", text: "Check this" }],
	...{ author: "Sam", title: "Draft", customXml: "<data>openware</data>" },
});
document("template.dotx", {
	kind: "dotx",
	theme: HARBOR,
	blocks: ["Dear customer,", "Yours sincerely,"],
});
save("broken.docx", "This is a plain text file, not a document.\n");

save(
	"people.csv",
	`${[
		"First Name,Last Name,Company,City,Email",
		"Ana,Lima,Harbour Ltd,Lisbon,ana@example.com",
		"Ben,Okoro,,Leeds,ben@example.com",
		"Chloe,Martin,Atlas SA,Lyon,chloe@example.com",
	].join("\n")}\n`,
);
save("teal.thmx", themeFile(TEAL));
save("notes.txt", "First line\nSecond line");
save("notes.md", "# Plan\n\nSome **bold** text.\n\n- One\n- Two\n");
save(
	"letter.rtf",
	"{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0\\fswiss\\fcharset0 Inter;}}\n\\pard\\qc\\f0\\fs24 Dear reader\\par\n\\pard\\ql\\b\\fs28 Good morning}\n",
);
save(
	"page.html",
	'<!DOCTYPE html>\n<html lang="en-GB">\n<head>\n<meta charset="utf-8">\n<title>Page</title>\n</head>\n<body>\n<h1>Plan</h1>\n<p>Some <b>bold</b> text.</p>\n<script>document.title = "Changed by a script";</script>\n</body>\n</html>\n',
);

const ODF = "urn:oasis:names:tc:opendocument:xmlns";
const SPACES = {
	"xmlns:office": `${ODF}:office:1.0`,
	"xmlns:style": `${ODF}:style:1.0`,
	"xmlns:text": `${ODF}:text:1.0`,
	"xmlns:fo": `${ODF}:xsl-fo-compatible:1.0`,
	"xmlns:svg": `${ODF}:svg-compatible:1.0`,
	"office:version": "1.2",
};
const ODT = "application/vnd.oasis.opendocument.text";
const XML = '<?xml version="1.0" encoding="UTF-8"?>\n';

/** letter.odt: Dear reader in the automatic style P1, centred, and Good morning in P2 and, for its look, T1. */
function letter(): Uint8Array {
	const style = (name: string, family: string, properties: string) =>
		tag(
			"style:style",
			{
				"style:name": name,
				"style:family": family,
				"style:parent-style-name": family === "paragraph" ? "Standard" : undefined,
			},
			properties,
		);
	const automatic = tag(
		"office:automatic-styles",
		{},
		style("P1", "paragraph", '<style:paragraph-properties fo:text-align="center"/>'),
		style("P2", "paragraph", '<style:paragraph-properties fo:text-align="start"/>'),
		style("T1", "text", '<style:text-properties fo:font-size="14pt" fo:font-weight="bold"/>'),
	);
	const bold = tag("text:span", { "text:style-name": "T1" }, "Good morning");
	const text = tag(
		"office:text",
		{},
		tag("text:p", { "text:style-name": "P1" }, "Dear reader"),
		tag("text:p", { "text:style-name": "P2" }, bold),
	);
	const content = tag("office:document-content", SPACES, automatic, tag("office:body", {}, text));
	const fonts = tag(
		"office:font-face-decls",
		{},
		'<style:font-face style:name="Inter" svg:font-family="Inter"/>',
	);
	const look = '<style:text-properties style:font-name="Inter" fo:font-size="12pt"/>';
	const styles = tag(
		"office:document-styles",
		SPACES,
		fonts,
		tag(
			"office:styles",
			{},
			tag("style:default-style", { "style:family": "paragraph" }, look),
			'<style:style style:name="Standard" style:family="paragraph" style:class="text"/>',
		),
	);
	const entry = (path: string, type: string) =>
		tag("manifest:file-entry", { "manifest:full-path": path, "manifest:media-type": type });
	const manifest = tag(
		"manifest:manifest",
		{ "xmlns:manifest": `${ODF}:manifest:1.0`, "manifest:version": "1.2" },
		entry("/", ODT),
		entry("content.xml", "text/xml"),
		entry("styles.xml", "text/xml"),
	);
	return zip(
		[
			["mimetype", ODT],
			["content.xml", XML + content],
			["styles.xml", XML + styles],
			["META-INF/manifest.xml", XML + manifest],
		],
		["mimetype"],
	);
}
save("letter.odt", letter());

save("photo.png", photo);
copyFileSync(`${SLIDES}photo.jpg`, `${OUT}photo.jpg`);
save(
	"logo.svg",
	'<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100"><rect width="200" height="100" fill="#0000FF"/></svg>\n',
);
const inside = (value: number) => value >= 50 && value < 150;
save(
	"subject.png",
	png(200, 200, (x, y) => (inside(x) && inside(y) ? "#FF0000" : "#FFFFFF")),
);

import { copyFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { png } from "../../harness/office/binary.ts";
import { HARBOR, TEAL, themeFile } from "../../harness/office/theme.ts";
import { DECK } from "./deck.ts";
import { type DeckSpec, writePptx } from "./pptx-write.ts";

// Makes the Slides fixtures of product/fixtures/slides/ that the spec's header describes:
//   node tests/validation/slides/make-fixtures.ts
// Three are made with other tools from what this writes, in a Python environment of their own:
//   locked.pptx  deck.pptx encrypted with the password openware, as the desktop editor encrypts
//                (msoffcrypto-tool: OOXMLFile(deck).encrypt("openware", out))
//   photo.jpg    Pillow: a 1600 x 1200 grey ramp from black on the left to white on the right,
//                saved as JPEG with dpi=(96, 96)
//   clip.mp4     ffmpeg (imageio-ffmpeg): -f lavfi -i color=c=0x00FF00:s=320x240:r=25:d=2
//                -c:v libx264 -pix_fmt yuv420p -an

const OUT = fileURLToPath(new URL("../../../product/fixtures/slides/", import.meta.url));
const AUDIO = fileURLToPath(
	new URL("../../../product/fixtures/audio-editor/tone.wav", import.meta.url),
);

const save = (name: string, content: Uint8Array | string) => writeFileSync(OUT + name, content);
const [, , numbers] = DECK.slides;

save("deck.pptx", writePptx(DECK));
save("blank.pptx", writePptx({ slides: [{ layout: "Blank" }] }));
save(
	"other.pptx",
	writePptx({
		theme: HARBOR,
		slides: ["Imported one", "Imported two"].map((text) => ({
			layout: "Title and Content",
			text: [[text], []],
		})),
	}),
);
save(
	"template.potx",
	writePptx({ theme: HARBOR, kind: "potx", slides: [{ layout: "Title Slide", text: [[], []] }] }),
);
save("theme.thmx", themeFile(TEAL));

const extra: DeckSpec = {
	...DECK,
	author: "Sam",
	comments: [{ slide: 1, author: "Sam", text: "Check numbers" }],
	customXml: "<data>openware</data>",
	slides: [
		...DECK.slides.slice(0, 2),
		{
			...numbers,
			shapes: [
				...numbers.shapes,
				{ name: "Off", left: 1000, top: 100, width: 100, height: 50 },
				{ name: "Ghost", left: 100, top: 400, width: 100, height: 50, hidden: true },
			],
		},
	],
};
save("extra.pptx", writePptx(extra));
save(
	"newsflash.pptx",
	writePptx({
		slides: DECK.slides.map((slide, index) =>
			index === 1
				? { ...slide, transition: '<p:transition spd="slow"><p:newsflash/></p:transition>' }
				: slide,
		),
	}),
);
const chart = { categories: ["Q1", "Q2", "Q3", "Q4"], series: "Revenue", values: [10, 20, 30, 40] };
save(
	"chart.pptx",
	writePptx({
		slides: [
			{
				layout: "Title Only",
				text: [["Sales"]],
				shapes: [{ name: "Chart 2", left: 120, top: 100, width: 720, height: 400, chart }],
			},
		],
	}),
);

save(
	"photo.png",
	png(400, 300, (x) => (x < 200 ? "#FF0000" : "#0000FF")),
);
save(
	"logo.svg",
	'<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100"><rect width="200" height="100" fill="#0000FF"/></svg>\n',
);
copyFileSync(AUDIO, `${OUT}tone.wav`);
save("outline.txt", "Plan\n\tGoals\n\tRisks\nBudget\n\tCosts\n");
save("notes.txt", "Remember to bring the printed handouts and the projector cable.\n");

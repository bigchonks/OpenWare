import { damagedFileTests } from "../harness/damaged.ts";

damagedFileTests([
	{
		command: "open",
		files: ["deck.pptx", "chart.pptx", "extra.pptx", "newsflash.pptx", "locked.pptx"],
	},
	{ command: "file.new-from-template", files: ["template.potx"] },
	{ command: "slide.reuse", files: ["other.pptx"] },
	{ command: "slide.from-outline", files: ["outline.txt"] },
	{ command: "design.browse-themes", files: ["theme.thmx"] },
	{ command: "insert.pictures", files: ["photo.png", "photo.jpg", "logo.svg"] },
	{ command: "insert.audio", files: ["tone.wav"] },
	{ command: "insert.video", files: ["clip.mp4"] },
]);

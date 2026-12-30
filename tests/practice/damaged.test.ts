import { damagedFileTests } from "../harness/damaged.ts";

damagedFileTests([
	{ command: "open", files: ["alpha.pdf", "beta.pdf", "gamma.pdf"] },
	{ command: "file.add-pdfs", files: ["beta.pdf"] },
	{ command: "file.interleave", files: ["gamma.pdf"] },
	{ command: "file.add-images", files: ["photo.png"] },
	{ command: "file.add-text", files: ["notes.txt"] },
]);

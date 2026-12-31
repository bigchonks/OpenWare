import type { Capability } from "@openware/tool-sdk";

/** What each bridge capability lets a tool do, in words for users. */
export const CAPABILITY_TEXT: Record<Capability, string> = {
	"files.open": "Opens files you choose from your device",
	"files.save": "Saves files to your device when you ask",
	"files.send": "Sends files it made to another app when you ask",
	"files.print": "Opens the print dialog on documents it made when you ask",
	"audio.record": "Records from your microphone once you allow it",
	"storage.scratch": "Keeps working files in this browser",
	"render.submit": "Sends render jobs to the server",
	"ui.theme": "Uses the Openware colours",
	"ui.toast": "Shows notifications",
	"ui.dialog": "Asks for confirmation in dialogs",
	"telemetry.event": "Sends anonymous usage counts",
	"user.current": "Reads your display name and plan",
	"entitlements.check": "Checks which features your plan includes",
	"cloud.list": "Lists files in your cloud storage",
	"cloud.open": "Opens files from your cloud storage",
	"cloud.save": "Saves files to your cloud storage and can replace files already there",
	"session.state": "Saves your work as a session in your account, which reopens where you left off",
	"session.live": "Lets you work on a document together with people you share it with",
};

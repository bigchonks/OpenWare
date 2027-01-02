import { connect } from "@openware/tool-sdk";
import { trackSession } from "@openware/tool-sdk/headless";
import { render } from "solid-js/web";
import { Frame } from "./app/frame.tsx";
import { createSession } from "./headless.ts";
import { takeAccountName } from "./model/account-name.ts";
import "./main.css";

const openware = await connect();
const user = await openware.user.current().catch(() => null);
takeAccountName(user?.displayName);
const session = trackSession(await createSession(openware));
const root = document.getElementById("root");

if (root !== null) {
	render(() => <Frame openware={openware} session={session} />, root);
}

//! AI agents in a browser. No program on the computer can reach the page, so there is no switch for
//! them. Openware's own assistant works in it when the person asks it to.

/// The name the assistant's link goes by.
pub const AGENT_NAME: &str = "audio-editor";

/// Whether there is a switch for agents to offer.
pub const AGENTS_OFFERED: bool = false;

/// Whether the person lets agents use the open window.
pub fn agents_allowed() -> bool {
    false
}

//! AI agents in a browser, where none can reach the page, so there is no switch for them.

/// Whether there is a switch for agents to offer.
pub const AGENTS_OFFERED: bool = false;

/// Whether the person lets agents use the open window.
pub fn agents_allowed() -> bool {
    false
}

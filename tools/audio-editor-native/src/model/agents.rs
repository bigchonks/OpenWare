//! Whether AI agents may use the open window (audio.agents): a switch the person sets in
//! Preferences, which openware_native::agent keeps between sessions.

use openware_native::agent::live;

/// The name the tool's command line, MCP server and open window share: it names the folder of
/// their agent files.
pub const AGENT_NAME: &str = "audio-editor";

/// Whether there is a switch for agents to offer.
pub const AGENTS_OFFERED: bool = true;

/// Whether the person lets agents use the open window; off until they switch it on.
pub fn agents_allowed() -> bool {
    live::allowed(AGENT_NAME)
}

/// Lets agents use the open window, or stops them; the problem when the switch cannot be kept.
pub fn allow_agents(on: bool) -> Result<(), String> {
    let kept = live::allow(AGENT_NAME, on);
    kept.map_err(|error| format!("The switch for AI agents cannot be kept: {error}"))
}

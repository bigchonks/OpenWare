use super::COMMANDS;
use crate::model::project::Track;
use crate::model::session::Session;
use crate::shared::json::Json;

/// A selected track of 8 frames at full level at 8 Hz, split into clips at each time of `splits`,
/// with `start` to `end` selected; then `command`, an id with its args after a space when it
/// has any, run on it.
fn faded(command: &str, splits: &[f64], (start, end): (f64, f64)) -> Session {
    let (command, args) = command.split_once(' ').unwrap_or((command, "null"));
    let mut track = Track::new("level", 8, vec![vec![1.0; 8]]);
    splits.iter().for_each(|&time| track.split_at(time));
    track.selected = true;
    let mut session = Session::new(COMMANDS.to_vec(), None);
    session.project.tracks.push(track);
    let selection = &mut session.project.selection;
    (selection.start, selection.end) = (start, end);
    let args = Json::parse(args).unwrap();
    assert_eq!(session.run(command, &args), Ok(Json::Null));
    session
}

/// Each frame's level in eighths, across the track's clips in order.
fn eighths(session: &Session) -> Vec<f32> {
    let clips = &session.project.tracks[0].clips;
    let samples = clips.iter().flat_map(|clip| clip.channels[0].iter());
    samples.map(|sample| sample * 8.0).collect()
}

#[test]
fn fade_in_rises_in_a_line_from_silence_at_the_selection_start() {
    let session = faded("effect.fade-in", &[], (0.0, 1.0));
    assert_eq!(eighths(&session), [0.0, 1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0]);
    let last = session.project.history.steps.last();
    assert_eq!(last.map(|step| step.name.as_str()), Some("Fade In"));
}

#[test]
fn fade_out_falls_in_a_line_to_silence_at_the_last_selected_frame() {
    let session = faded("effect.fade-out", &[], (0.0, 1.0));
    assert_eq!(eighths(&session), [7.0, 6.0, 5.0, 4.0, 3.0, 2.0, 1.0, 0.0]);
}

#[test]
fn a_fade_across_clips_follows_each_frame_s_place_in_the_selection() {
    let session = faded("effect.fade-in", &[0.5], (0.25, 0.75));
    let levels = [8.0, 8.0, 0.0, 2.0, 4.0, 6.0, 8.0, 8.0];
    assert_eq!(eighths(&session), levels);
    assert_eq!(session.project.tracks[0].clips.len(), 2);
}

#[test]
fn a_fade_without_audio_selected_asks_for_some() {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    let refused = session.run("effect.fade-out", &Json::Null);
    assert!(refused.is_err_and(|text| text.contains("Fade Out")));
    assert!(super::FADE_OUT.fields.is_empty() && super::FADE_IN.group == "Fading");
}

#[test]
fn studio_fade_out_falls_along_a_square_curve_to_silence() {
    let session = faded("effect.studio-fade-out", &[], (0.0, 1.0));
    let levels = eighths(&session);
    let curve = (0..8).map(|place| 8.0 * (1.0 - place as f32 / 7.0).powi(2));
    let close = levels
        .iter()
        .zip(curve)
        .all(|(level, want)| (level - want).abs() < 1e-4);
    assert!(close, "{levels:?}");
    assert_eq!(levels[7], 0.0);
    assert!(super::STUDIO_FADE_OUT.fields.is_empty() && super::STUDIO_FADE_OUT.group == "Fading");
}

#[test]
fn studio_fade_out_closes_on_high_frequencies_first() {
    let rate = 44_100.0;
    let mut level = vec![1.0_f32; 44_100];
    let mut high: Vec<f32> = (0..44_100).map(|frame| [1.0, -1.0][frame % 2]).collect();
    super::studio_fade_out(&mut level, &Json::Null, rate);
    super::studio_fade_out(&mut high, &Json::Null, rate);
    let late = 39_690;
    assert!(level[late] > 0.009 && high[late].abs() < 0.001);
    assert!(high[100].abs() > 0.8 * level[100]);
}

/// Each frame's level in eighths after Adjustable Fade with `args` across the whole track.
fn adjusted(args: &str) -> Vec<f32> {
    let command = format!("effect.adjustable-fade {args}");
    eighths(&faded(&command, &[], (0.0, 1.0)))
}

#[test]
fn adjustable_fade_rises_from_its_start_level_to_its_end_level() {
    let levels = adjusted(r#"{"fadeType": "fade-up", "start": 50, "end": 100}"#);
    assert_eq!((levels[0], levels[7]), (4.0, 8.0));
    assert!((levels[1] - 32.0 / 7.0).abs() < 1e-5, "{levels:?}");
    assert_eq!(super::ADJUSTABLE_FADE.group, "Fading");
}

#[test]
fn a_handy_preset_overrides_the_other_settings() {
    let args = r#"{"fadeType": "fade-up", "start": 50, "handyPresets": "linear-out"}"#;
    let levels = adjusted(args);
    let line = (0..8).map(|place| 8.0 - 8.0 * place as f32 / 7.0);
    assert!(
        levels
            .iter()
            .zip(line)
            .all(|(level, want)| (level - want).abs() < 1e-5)
    );
    assert_eq!(levels[7], 0.0);
}

#[test]
fn levels_in_db_gain_and_s_curves_shape_the_fade() {
    let exponential = adjusted(r#"{"handyPresets": "exponential-in"}"#);
    assert!((exponential[0] - 0.008).abs() < 1e-6 && exponential[7] == 8.0);
    let curve = adjusted(r#"{"fadeType": "s-curve-up"}"#);
    let mirrored = (0..8).all(|place| (curve[place] + curve[7 - place] - 8.0).abs() < 1e-5);
    assert!(mirrored && curve[1] < 8.0 / 7.0, "{curve:?}");
}

#[test]
fn mid_fade_adjust_bends_the_curve() {
    let rounded = super::gain(("fade-up", 50.0, false, 0.0, 100.0), 0.25);
    assert!((rounded - 0.5).abs() < 1e-12);
    let down = super::gain(("fade-down", -50.0, false, 0.0, 100.0), 0.5);
    assert!((down - 0.25).abs() < 1e-12);
}

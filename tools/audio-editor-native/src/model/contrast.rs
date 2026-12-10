//! Contrast Analysis measurements and report.

use crate::shared::{json::Json, time::format_time};

/// dB difference WCAG 2 requires.
const WCAG_2: f64 = 20.0;

/// Span and average RMS dB (-inf for silence).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Measured {
    pub start: f64,
    pub end: f64,
    pub level: f64,
}

/// Measurements, kept until Reset.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Contrast {
    pub foreground: Option<Measured>,
    pub background: Option<Measured>,
}

impl Contrast {
    /// Foreground minus background dB, if both measured, not silent.
    pub fn difference(&self) -> Option<f64> {
        let (foreground, background) = (self.foreground?, self.background?);
        Some(foreground.level - background.level).filter(|difference| difference.is_finite())
    }

    /// Result text: difference and WCAG 2 verdict.
    pub fn message(&self) -> String {
        match (self.difference(), self.foreground.zip(self.background)) {
            (Some(difference), _) if difference >= WCAG_2 => {
                format!("Average RMS difference {difference:.1} dB, passes WCAG 2")
            }
            (Some(difference), _) => format!(
                "Average RMS difference {difference:.1} dB, does not pass WCAG 2, which needs \
                 {WCAG_2:.0} dB"
            ),
            (None, Some(_)) => "The difference cannot be found where the audio is silent".into(),
            (None, None) => "Measure the foreground and the background".into(),
        }
    }

    /// Levels, difference, passes (null if unknown), message.
    pub fn result(&self) -> Json {
        let level = |side: Option<Measured>| side.map_or(Json::Null, |m| Json::Number(m.level));
        let difference = self.difference();
        let passes = difference.map_or(Json::Null, |d| Json::Bool(d >= WCAG_2));
        Json::object([
            ("foreground", level(self.foreground)),
            ("background", level(self.background)),
            ("difference", difference.map_or(Json::Null, Json::Number)),
            ("passes", passes),
            ("message", self.message().as_str().into()),
        ])
    }

    /// Text report for project `title`.
    pub fn report(&self, title: &str) -> String {
        let foreground = described("Foreground", self.foreground);
        let background = described("Background", self.background);
        let found = self.difference();
        let difference = found.map_or("indeterminate".into(), |d| format!("{d:.1}"));
        let passes = found.map(|d| d >= WCAG_2);
        let verdict = passes.map_or("indeterminate", |passes| ["Fail", "Pass"][passes as usize]);
        format!(
            "WCAG 2.0 Success Criteria 1.4.7 Contrast Results\n\nFilename = {title}\n\
             {foreground}{background}Results\nDifference = {difference} Average RMS dB\n\
             Success Criteria 1.4.7 of WCAG 2.0: {verdict}\n"
        )
    }
}

/// Report lines for measurement `name`.
fn described(name: &str, measured: Option<Measured>) -> String {
    let Some(Measured { start, end, level }) = measured else {
        return format!("{name}\nNot measured\n");
    };
    let level = if level.is_finite() {
        format!("{level:.1} dB")
    } else {
        "zero".into()
    };
    let (start, end) = (format_time(start), format_time(end));
    format!("{name}\nTime started = {start}\nTime ended = {end}\nAverage RMS = {level}\n")
}

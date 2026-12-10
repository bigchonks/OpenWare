//! Frequency Analysis (audio.plot-spectrum).

use crate::model::{process::selected_audio, project::Project};
use crate::shared::{json::Json, spectrum::analyse};

/// Only Spectrum plots dB.
pub const ALGORITHMS: [&str; 5] = [
    "Spectrum",
    "Standard Autocorrelation",
    "Cuberoot Autocorrelation",
    "Enhanced Autocorrelation",
    "Cepstrum",
];

/// In samples.
pub const SIZES: [&str; 11] = [
    "128", "256", "512", "1024", "2048", "4096", "8192", "16384", "32768", "65536", "131072",
];

pub const FUNCTIONS: [&str; 10] = [
    "Rectangular window",
    "Bartlett window",
    "Hamming window",
    "Hann window",
    "Blackman window",
    "Blackman-Harris window",
    "Welch window",
    "Gaussian(a=2.5) window",
    "Gaussian(a=3.5) window",
    "Gaussian(a=4.5) window",
];

/// Max samples analysed.
const MOST: usize = 10_485_760;

/// Chosen option indices.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Settings {
    pub algorithm: usize,
    pub size: usize,
    pub function: usize,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            algorithm: 0,
            size: 3,
            function: 3,
        }
    }
}

impl Settings {
    /// Missing = default, unknown = error.
    pub fn read(options: &Json) -> Result<Settings, String> {
        let defaults = Settings::default();
        let size = options.get("size").map(|size| match size {
            Json::Number(size) => size.to_string(),
            other => other.as_str().unwrap_or_default().into(),
        });
        Ok(Settings {
            algorithm: choice(options, "algorithm", &ALGORITHMS)?.unwrap_or(defaults.algorithm),
            size: size.map_or(Ok(defaults.size), |size| position(&SIZES, "size", &size))?,
            function: choice(options, "function", &FUNCTIONS)?.unwrap_or(defaults.function),
        })
    }

    /// Save options.
    pub fn options(&self) -> Json {
        let algorithm = slug(ALGORITHMS[self.algorithm]);
        Json::object([
            ("format", "spectrum".into()),
            ("algorithm", algorithm.as_str().into()),
            ("size", Json::Number(self.analysed().1 as f64)),
            ("function", slug(FUNCTIONS[self.function]).as_str().into()),
        ])
    }

    fn analysed(&self) -> (usize, usize, usize) {
        (self.algorithm, 128 << self.size, self.function)
    }
}

fn choice(args: &Json, key: &str, options: &[&str]) -> Result<Option<usize>, String> {
    let named = args.get(key).and_then(Json::as_str);
    named.map(|named| position(options, key, named)).transpose()
}

/// Index of `named`, as shown or slugged.
fn position(options: &[&str], key: &str, named: &str) -> Result<usize, String> {
    let found = options.iter().position(|o| *o == named || slug(o) == named);
    found.ok_or_else(|| format!("{named} is not a {key} Frequency Analysis offers"))
}

fn slug(option: &str) -> String {
    option.to_lowercase().replace(' ', "-")
}

/// Mixed selection's (Hz, level), ascending.
pub fn plot(project: &Project, settings: Settings) -> Result<Vec<(f64, f64)>, String> {
    let (audio, rate) = mixed(project)?;
    Ok(analyse(&audio, f64::from(rate), settings.analysed()))
}

/// Heading, then tab-separated Hz and level lines.
pub fn text(project: &Project, settings: Settings) -> Result<String, String> {
    let points = plot(project, settings)?;
    let unit = if settings.algorithm == 0 { " (dB)" } else { "" };
    let lines = points.iter().map(|(x, y)| format!("{x:.6}\t{y:.6}\n"));
    Ok(format!("Frequency (Hz)\tLevel{unit}\n") + &lines.collect::<String>())
}

/// Summed selection and rate.
fn mixed(project: &Project) -> Result<(Vec<f32>, u32), String> {
    let span = (project.selection.start, project.selection.end);
    let tracks = project.tracks.iter().filter(|track| track.audio_selected());
    let tracks: Vec<_> = tracks.filter(|_| span.1 > span.0).collect();
    let Some(rate) = tracks.first().map(|track| track.rate) else {
        return Err("Please select some audio to plot its spectrum.".into());
    };
    if tracks.iter().any(|track| track.rate != rate) {
        return Err("To plot the spectrum, all selected tracks must have the same rate.".into());
    }
    let mut sum: Vec<f32> = Vec::new();
    for channel in tracks.iter().flat_map(|track| selected_audio(track, span)) {
        sum.resize(sum.len().max(channel.len().min(MOST)), 0.0);
        sum.iter_mut().zip(channel).for_each(|(to, x)| *to += x);
    }
    Ok((sum, rate))
}

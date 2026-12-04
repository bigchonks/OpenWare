//! The search over the apps, as the website's (apps/shell/src/search.ts): every word of a search
//! must fit the app, in its own text, as a typing mistake of one of its words, or through a topic.
//! A topic lists the words for a kind of work and the well-known programs for it, so "audacity"
//! finds the audio apps. The topics are the website's own file, and both run the same cases.

use std::collections::BTreeSet;
use std::sync::OnceLock;

use serde_json::Value;

use super::rows::Row;

const TOPICS: &str = include_str!("../../../shell/src/search-topics.json");
/// Words that describe the search, not the app: "audacity alternative", "free pdf app".
const FILLER: &str = "a an the to for of in my like similar alternative alternatives replacement \
    instead vs app apps software program free online web browser based best open source";
const SHORTEST_PREFIX: usize = 3;
const NAME: u32 = 8;
const TEXT: u32 = 4;
const TYPO: u32 = 3;
const TOPIC: u32 = 2;

/// A letter without its accent, for the accented letters of Openware's languages that are
/// written in Latin script. The website drops the same accents.
fn plain(letter: char) -> char {
    const ACCENTED: [(&str, char); 14] = [
        ("àáâãäåāăą", 'a'),
        ("çćĉċč", 'c'),
        ("ď", 'd'),
        ("èéêëēĕėęě", 'e'),
        ("ĝğġģ", 'g'),
        ("ìíîïĩīĭį", 'i'),
        ("ñńņň", 'n'),
        ("òóôõöōŏő", 'o'),
        ("ŕŗř", 'r'),
        ("śŝşš", 's'),
        ("ţť", 't'),
        ("ùúûüũūŭůűų", 'u'),
        ("ýÿŷ", 'y'),
        ("źżž", 'z'),
    ];
    let found = ACCENTED
        .iter()
        .find(|(letters, _)| letters.contains(letter));
    found.map_or(letter, |(_, base)| *base)
}

/// The words of a text: lower case, without accents, split at everything that is no letter or digit.
pub fn words(text: &str) -> Vec<String> {
    let folded: String = text
        .chars()
        .flat_map(char::to_lowercase)
        .map(plain)
        .map(|letter| {
            if letter.is_alphanumeric() {
                letter
            } else {
                ' '
            }
        })
        .collect();
    folded.split_whitespace().map(str::to_owned).collect()
}

/// How many typing mistakes a word of this length may hold and still count.
fn allowance(word: &str) -> usize {
    match word.chars().count() {
        9.. => 2,
        5.. => 1,
        _ => 0,
    }
}

/// Whether two words are within `limit` edits; swapping neighbouring letters is one edit.
pub fn near(a: &str, b: &str, limit: usize) -> bool {
    if a == b {
        return true;
    }
    let (a, b): (Vec<char>, Vec<char>) = (a.chars().collect(), b.chars().collect());
    if limit == 0 || a.len().abs_diff(b.len()) > limit {
        return false;
    }
    let mut before_last: Vec<usize> = Vec::new();
    let mut last: Vec<usize> = (0..=b.len()).collect();
    for row in 1..=a.len() {
        let mut current = vec![row];
        for column in 1..=b.len() {
            let same = a[row - 1] == b[column - 1];
            let mut cost = (last[column] + 1)
                .min(current[column - 1] + 1)
                .min(last[column - 1] + usize::from(!same));
            let swapped =
                row > 1 && column > 1 && a[row - 1] == b[column - 2] && a[row - 2] == b[column - 1];
            if swapped {
                cost = cost.min(before_last[column - 2] + 1);
            }
            current.push(cost);
        }
        before_last = std::mem::replace(&mut last, current);
    }
    last[b.len()] <= limit
}

/// A topic's term, or one spelling of a program's name.
struct Phrase {
    topic: usize,
    words: Vec<String>,
    /// The program's display name; none for a topic's own terms.
    software: Option<String>,
}

struct Topics {
    /// For each topic, the terms that name it in an app's own text.
    terms: Vec<Vec<Vec<String>>>,
    phrases: Vec<Phrase>,
}

fn strings(topic: &Value, name: &str) -> Vec<String> {
    let listed = topic[name].as_array().into_iter().flatten();
    listed
        .filter_map(Value::as_str)
        .map(str::to_owned)
        .collect()
}

fn topics() -> &'static Topics {
    static READ: OnceLock<Topics> = OnceLock::new();
    READ.get_or_init(|| {
        let listed: Vec<Value> = serde_json::from_str(TOPICS).unwrap_or_default();
        let mut read = Topics {
            terms: Vec::new(),
            phrases: Vec::new(),
        };
        for (topic, entry) in listed.iter().enumerate() {
            let terms = strings(entry, "terms");
            for term in terms.iter().chain(&strings(entry, "hints")) {
                read.phrases.push(Phrase {
                    topic,
                    words: words(term),
                    software: None,
                });
            }
            read.terms
                .push(terms.iter().map(|term| words(term)).collect());
            for program in strings(entry, "software") {
                let name = program.split('|').next().unwrap_or_default().to_owned();
                for spelling in program.split('|') {
                    read.phrases.push(Phrase {
                        topic,
                        words: words(spelling),
                        software: Some(name.clone()),
                    });
                }
            }
        }
        read
    })
}

/// Whether a term names its topic in an app's words: as a word, its plural, or the start of a
/// longer word; a term of several words as that run of words.
fn names(term: &[String], own: &[String]) -> bool {
    match term {
        [word] => own.iter().any(|each| {
            each == word
                || each.strip_suffix('s') == Some(word.as_str())
                || (word.chars().count() >= 5 && each.starts_with(word.as_str()))
        }),
        _ => own.windows(term.len().max(1)).any(|run| run == term),
    }
}

/// An app's own text, folded once for a search.
struct Subject {
    name: String,
    text: String,
    words: Vec<String>,
    topics: BTreeSet<usize>,
}

impl Subject {
    fn of(row: &Row) -> Self {
        let own = words(&format!("{} {} {}", row.name, row.description, row.project));
        let about = topics().terms.iter().enumerate();
        Self {
            name: words(&row.name).join(" "),
            text: own.join(" "),
            topics: about
                .filter(|(_, terms)| terms.iter().any(|term| names(term, &own)))
                .map(|(topic, _)| topic)
                .collect(),
            words: own,
        }
    }

    /// How well one word of a search fits the app; 0 when it does not.
    fn score(&self, word: &str, about: &BTreeSet<usize>) -> u32 {
        if self.name.contains(word) {
            NAME
        } else if self.text.contains(word) {
            TEXT
        } else if self.words.iter().any(|own| near(word, own, allowance(own))) {
            TYPO
        } else if about.intersection(&self.topics).next().is_some() {
            TOPIC
        } else {
            0
        }
    }
}

/// How a phrase fits the search from the word at `start`: the number of words it takes and
/// whether it was typed in full. The last word of a search may still be being typed, so it also
/// counts as the start of a word, and a phrase may stop short after it.
fn fit(typed: &[String], start: usize, phrase: &Phrase) -> Option<(usize, bool)> {
    let taken = phrase.words.len().min(typed.len() - start);
    let mut in_full = taken == phrase.words.len();
    for (offset, expected) in phrase.words.iter().take(taken).enumerate() {
        let word = &typed[start + offset];
        if near(word, expected, allowance(expected)) {
            continue;
        }
        let last = start + offset == typed.len() - 1;
        let unfinished =
            word.chars().count() >= SHORTEST_PREFIX && expected.starts_with(word.as_str());
        if !(last && unfinished) {
            return None;
        }
        in_full = false;
    }
    Some((taken, in_full))
}

/// A program a search names in full: where its name starts and how many words it takes.
struct Named<'a> {
    at: usize,
    words: usize,
    software: &'a str,
}

/// The named programs in the order typed, without those inside a longer name: "Adobe" in
/// "Adobe Acrobat".
fn programs(mut named: Vec<Named>) -> Vec<String> {
    let within = |inner: &Named, outer: &Named| {
        outer.words > inner.words
            && outer.at <= inner.at
            && inner.at + inner.words <= outer.at + outer.words
    };
    let inside: Vec<bool> = named
        .iter()
        .map(|each| named.iter().any(|other| within(each, other)))
        .collect();
    let mut kept = inside.iter();
    named.retain(|_| !kept.next().copied().unwrap_or(false));
    named.sort_by_key(|each| each.at);
    let mut listed: Vec<String> = Vec::new();
    for each in named {
        if !listed.iter().any(|known| known == each.software) {
            listed.push(each.software.to_owned());
        }
    }
    listed
}

/// For each word of a search the topics it points to, and the programs the search names.
fn read(typed: &[String]) -> (Vec<BTreeSet<usize>>, Vec<String>) {
    let mut about = vec![BTreeSet::new(); typed.len()];
    let mut named = Vec::new();
    for phrase in &topics().phrases {
        for start in 0..typed.len() {
            let Some((taken, in_full)) = fit(typed, start, phrase) else {
                continue;
            };
            for topics in &mut about[start..start + taken] {
                topics.insert(phrase.topic);
            }
            if let (true, Some(software)) = (in_full, phrase.software.as_deref()) {
                named.push(Named {
                    at: start,
                    words: taken,
                    software,
                });
            }
        }
    }
    (about, programs(named))
}

/// An app a search found.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Match {
    /// The app's place among the rows searched.
    pub index: usize,
    /// True when the app matched through what it is about, not through its own text.
    pub similar: bool,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Search {
    /// The apps found, best first.
    pub matches: Vec<Match>,
    /// Well-known programs the search named, such as "Audacity".
    pub software: Vec<String>,
}

/// The apps of `rows` a search finds, best first: an app's own match before a similar app, then
/// the better fit, then the order given. An empty search finds every app.
pub fn search<'a>(rows: impl IntoIterator<Item = &'a Row>, query: &str) -> Search {
    let rows = rows.into_iter();
    let every = words(query);
    let filler: Vec<&str> = FILLER.split_whitespace().collect();
    let meaningful: Vec<String> = every
        .iter()
        .filter(|word| !filler.contains(&word.as_str()))
        .cloned()
        .collect();
    let typed = if meaningful.is_empty() {
        every
    } else {
        meaningful
    };
    if typed.is_empty() {
        let matches = rows.enumerate().map(|(index, _)| Match {
            index,
            similar: false,
        });
        return Search {
            matches: matches.collect(),
            software: Vec::new(),
        };
    }
    let (about, software) = read(&typed);
    let mut scored: Vec<(Match, u32)> = rows
        .enumerate()
        .filter_map(|(index, row)| {
            let subject = Subject::of(row);
            let scores: Vec<u32> = typed
                .iter()
                .zip(&about)
                .map(|(word, about)| subject.score(word, about))
                .collect();
            let found = Match {
                index,
                similar: scores.contains(&TOPIC),
            };
            (!scores.contains(&0)).then(|| (found, scores.iter().sum()))
        })
        .collect();
    scored.sort_by_key(|(found, score)| (found.similar, std::cmp::Reverse(*score), found.index));
    Search {
        matches: scored.into_iter().map(|(found, _)| found).collect(),
        software,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::rows::Standing;

    fn row(id: &str, name: &str, description: &str, project: &str) -> Row {
        Row {
            id: id.to_owned(),
            name: name.to_owned(),
            description: description.to_owned(),
            project: project.to_owned(),
            standing: Standing::Browser,
            browser: true,
            installed: None,
            version: None,
            offered: false,
            size: 0,
            changes: Vec::new(),
            listed: None,
        }
    }

    #[test]
    fn words_drop_case_accents_and_punctuation() {
        assert_eq!(words("  Café-Éditeur 2.0! "), ["cafe", "editeur", "2", "0"]);
        assert_eq!(words("Menü ÀÉÎÕÜ"), ["menu", "aeiou"]);
        assert!(words(" - ").is_empty());
    }

    #[test]
    fn a_missing_extra_wrong_or_swapped_letter_is_one_edit() {
        for close in ["audacty", "audacityy", "audicity", "auadcity"] {
            assert!(near(close, "audacity", 1), "{close}");
        }
        assert!(!near("adcity", "audacity", 1));
        assert!(!near("pdf", "pdg", 0));
    }

    #[test]
    fn the_topics_file_is_read() {
        let read = topics();
        assert!(read.terms.len() >= 10);
        let named = |name: &str| {
            let software = read
                .phrases
                .iter()
                .filter_map(|phrase| phrase.software.as_deref());
            software.filter(|software| *software == name).count()
        };
        // One phrase for each spelling: "GarageBand|Garage Band".
        assert_eq!(named("GarageBand"), 2);
    }

    /// The cases the website's own search passes (apps/shell/src/search.test.ts).
    #[test]
    fn the_website_s_cases_give_the_same_apps() {
        let file = concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../shell/src/search-cases.json"
        );
        let shared: Value = serde_json::from_str(&std::fs::read_to_string(file).unwrap()).unwrap();
        let text = |value: &Value| value.as_str().unwrap().to_owned();
        let rows: Vec<Row> = shared["apps"]
            .as_array()
            .unwrap()
            .iter()
            .map(|app| {
                let field = |name: &str| text(&app[name]);
                row(
                    &field("id"),
                    &field("name"),
                    &field("description"),
                    &field("project"),
                )
            })
            .collect();
        let cases = shared["cases"].as_array().unwrap();
        assert!(cases.len() >= 20);
        for case in cases {
            let query = text(&case["query"]);
            let listed = |name: &str| -> Vec<String> {
                let ids = case[name].as_array().into_iter().flatten();
                ids.map(text).collect()
            };
            let found = search(&rows, &query);
            let ids = |similar: bool| -> Vec<String> {
                let matches = found
                    .matches
                    .iter()
                    .filter(|found| found.similar || !similar);
                matches.map(|found| rows[found.index].id.clone()).collect()
            };
            assert_eq!(ids(false), listed("found"), "{query}");
            assert_eq!(ids(true), listed("similar"), "{query}: similar");
            assert_eq!(found.software, listed("software"), "{query}: software");
        }
    }
}

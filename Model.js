// Dictionary API helpers. Pure data + URL building — no Qt, no Quickshell — so
// the same parse/build logic could be unit tested under node. The QML side
// owns the network call (curl via Process), text-field state, and rendering.

// ---- Languages ----
//
// Data-driven list of supported target languages. Each entry carries a
// BC-47-ish `value` (the dropdown's stored value), an English `label`
// for the menu, and the native `wikiName` — the heading Wiktionary uses
// for its own language section in that edition (e.g. "English" on
// en.wikt, "ภาษาไทย" on th.wikt, "日本語" on ja.wikt). The native name is
// what the parser matches against, so getting it right is the
// difference between a clean parse and an empty meaning[] on the
// first lookup.
//
// An edition that titles its sections in its own language (cy.wikt
// writes "Enw" for Noun, "Cynaniad" for Pronunciation) can carry a
// `sectionNames` map from those titles (lowercase) to the English keys
// the parser already knows; see wiktSectionKey below.
//
// Languages are listed roughly by coverage depth; the dropdown sorts
// them alphabetically by English label. The Free Dictionary per-language
// API isn't currently exercised — see apiBase below.
var LANGUAGES = [
  { value: "ar", label: "Arabic",        wikiName: "Arabic" },
  { value: "bn", label: "Bengali",       wikiName: "Bengali" },
  { value: "zh", label: "Chinese",       wikiName: "Chinese" },
  { value: "nl", label: "Dutch",         wikiName: "Dutch" },
  { value: "en", label: "English",       wikiName: "English" },
  { value: "fr", label: "French",        wikiName: "French" },
  { value: "de", label: "German",        wikiName: "German" },
  { value: "hi", label: "Hindi",         wikiName: "Hindi" },
  { value: "id", label: "Indonesian",    wikiName: "Indonesian" },
  { value: "it", label: "Italian",       wikiName: "Italian" },
  { value: "ja", label: "Japanese",      wikiName: "日本語" },
  { value: "ko", label: "Korean",        wikiName: "한국어" },
  { value: "ms", label: "Malay",         wikiName: "Malay" },
  { value: "fa", label: "Persian",       wikiName: "Persian" },
  { value: "pl", label: "Polish",        wikiName: "Polish" },
  { value: "pt", label: "Portuguese",    wikiName: "Portuguese" },
  { value: "ru", label: "Russian",       wikiName: "Russian" },
  { value: "es", label: "Spanish",       wikiName: "Spanish" },
  { value: "sw", label: "Swahili",       wikiName: "Swahili" },
  { value: "sv", label: "Swedish",       wikiName: "Swedish" },
  { value: "th", label: "Thai",          wikiName: "ภาษาไทย" },
  { value: "tr", label: "Turkish",       wikiName: "Turkish" },
  { value: "vi", label: "Vietnamese",    wikiName: "Vietnamese" },
  { value: "cy", label: "Welsh",         wikiName: "Cymraeg",
    // cy.wikt writes pronunciations as a bare /.../ with no "IPA:" label.
    bareIpa: true,
    // Wiktionary editions to read, in order: the first with an entry gives
    // the definitions, the rest fill in pronunciations. en.wikt's
    // "== Welsh ==" sections define in English (the interface language) and
    // mostly carry IPA; cy.wikt (definitions in Welsh) covers what en lacks.
    // See lookupArgs / parseWiktionaryFetch.
    editions: ["en", "cy"],
    // Welsh Wiktionary (Wiciadur) section titles → English parser keys.
    sectionNames: {
      // parts of speech
      "enw": "noun", "enw priod": "proper noun", "berf": "verb",
      "berfenw": "verb", "ansoddair": "adjective", "adferf": "adverb",
      "arddodiad": "preposition", "rhagenw": "pronoun",
      "cysylltair": "conjunction", "ebychiad": "interjection",
      "rhif": "numeral", "rhifol": "numeral", "bannod": "article",
      "geiryn": "particle", "rhagddodiad": "prefix", "ôl-ddodiad": "suffix",
      "ymadrodd": "phrase", "idiom": "idiom", "dihareb": "proverb",
      "llythyren": "letter", "byrfodd": "initialism",
      // everything else
      "cynaniad": "pronunciation", "geirdarddiad": "etymology",
      "cyfieithiadau": "translations", "termau cysylltiedig": "related terms",
      "tarddeiriau": "derived terms", "cyfansoddeiriau": "derived terms",
      "idiomau": "derived terms", "cyfystyron": "synonyms",
      "gwrthwynebeiriau": "antonyms", "homoffon": "homophones",
      "homoffonau": "homophones", "treigladau": "inflection",
      "rhediad": "conjugation", "cyfeiriadau": "references",
      "gweler hefyd": "see also", "dolenni allanol": "external links",
      "ffurfiau eraill": "alternative forms", "amrywiadau": "alternative forms",
      "nodiadau defnydd": "usage notes", "dyfyniadau": "quotations",
      "anagramau": "anagrams"
    } }
].sort(function (a, b) { return a.label.localeCompare(b.label) })

var LANG_BY_VALUE = {}
for (var i = 0; i < LANGUAGES.length; i++) LANG_BY_VALUE[LANGUAGES[i].value] = LANGUAGES[i]

function langLabel(value) {
  var l = LANG_BY_VALUE[String(value || "en").toLowerCase()]
  return l ? l.label : String(value || "en")
}
function langWikiName(value) {
  var l = LANG_BY_VALUE[String(value || "en").toLowerCase()]
  return l ? l.wikiName : "English"
}

function defaultLanguage() { return "en" }

function languages() { return LANGUAGES }

// ---- API layer ----
//
// URL construction for the Wiktionary MediaWiki extracts endpoint and
// the curl argv array that the QML Process element runs.
function apiBase(langCode) {
  var code = String(langCode || defaultLanguage()).trim().toLowerCase() || defaultLanguage()
  // Allowlist: only known Wiktionary editions may become a subdomain.
  // Without this, a future caller passing an arbitrary string could turn
  // the URL into an attacker domain via fragment/host tricks
  // (e.g. "evil.com#"). Falls back to the default language.
  if (!LANG_BY_VALUE[code]) code = defaultLanguage()
  return "https://" + code + ".wiktionary.org/w/api.php?action=query&prop=extracts&explaintext=1&format=json&titles="
}

// Build the curl argv for a single word lookup. encodeURIComponent is run by
// curl itself via the URL we hand it, but pre-encoding here keeps the visible
// fetch URL stable for logging / debugging. The User-Agent is required by
// the Wikimedia API ToS.
//
// A language with several `editions` (cy: en, then cy) fetches all of them in
// the same curl run. -w follows each response with a marker line giving its
// HTTP status and URL (curl writes it even when a transfer fails, with no
// body before it), so parseWiktionaryFetch knows which page each body is,
// whether it's missing, and whether Wiktionary refused it (429).
var FETCH_MARKER = "--omarchy-dictionary "

// Wikimedia's User-Agent policy asks API clients to name themselves with a
// way to reach the maintainer; clients that don't are throttled harder.
// https://meta.wikimedia.org/wiki/User-Agent_policy
var USER_AGENT = "omarchy-dictionary/1.0 (https://github.com/gitbugr/omarchy-dictionary)"
function lookupArgs(word, langCode) {
  var w = normalizeQuery(word)
  if (w === "") return []
  var args = [
    "curl", "-fsS", "--max-time", "5",
    "-H", "User-Agent: " + USER_AGENT
  ]
  var editions = editionsFor(langCode)
  if (editions.length > 1) args.push("-w", "\n" + FETCH_MARKER + "%{http_code} %{url_effective}\n")
  for (var i = 0; i < editions.length; i++) args.push(apiBase(editions[i]) + encodeURIComponent(w))
  return args
}

// A query as typed or pasted, made safe to look up: Unicode NFC (a Welsh ŵ
// typed as w + combining circumflex becomes the single ŵ page titles use),
// invisible characters dropped (zero-width space/joiners, word joiner, BOM,
// soft hyphen, control characters), and runs of whitespace, no-break spaces
// included, collapsed to one space and trimmed.
function normalizeQuery(word) {
  var s = String(word == null ? "" : word)
  if (typeof s.normalize === "function") {
    try { s = s.normalize("NFC") } catch (e) {}
  }
  s = s.replace(/[\u200B-\u200D\u2060\uFEFF\u00AD\u0000-\u0008\u000E-\u001F\u007F]/g, "")
  return s.replace(/[\s\u00A0\u2000-\u200A\u202F\u205F\u3000]+/g, " ").trim()
}

// The Wiktionary editions read for a language, in order of preference. Most
// languages have one: their own (fr → fr.wiktionary). A language entry can
// list several in `editions`, e.g. cy → ["en", "cy"].
function editionsFor(langCode) {
  var code = String(langCode || defaultLanguage()).trim().toLowerCase() || defaultLanguage()
  if (!LANG_BY_VALUE[code]) code = defaultLanguage()
  var listed = LANG_BY_VALUE[code].editions
  var out = []
  if (Array.isArray(listed)) {
    for (var i = 0; i < listed.length; i++) {
      var e = String(listed[i]).toLowerCase()
      if (LANG_BY_VALUE[e] && out.indexOf(e) < 0) out.push(e)
    }
  }
  return out.length ? out : [code]
}

// Split marked output into { "<url>": { body, status } }; null if it isn't
// marked. status is the HTTP code (0 when curl got no response at all).
function splitMarkedFetch(stdout) {
  var lines = String(stdout || "").split("\n")
  var fetched = {}, buffer = [], marked = false
  for (var i = 0; i < lines.length; i++) {
    if (lines[i].indexOf(FETCH_MARKER) === 0) {
      var m = /^(\d{3})\s+(\S+)/.exec(lines[i].substring(FETCH_MARKER.length).trim())
      if (m) fetched[m[2]] = { body: buffer.join("\n").trim(), status: parseInt(m[1], 10) }
      buffer = []
      marked = true
    } else {
      buffer.push(lines[i])
    }
  }
  return marked ? fetched : null
}

// What was fetched from this edition's API: { body, status }; an empty body
// and status 0 if it wasn't.
function fromEdition(fetched, edition) {
  var base = apiBase(edition)
  for (var url in fetched) {
    if (url.indexOf(base) === 0) return fetched[url]
  }
  return { body: "", status: 0 }
}

// Parse a lookupArgs run. One edition: as parseResponse. Several: the first
// edition, in the language's order, with a usable entry gives it; when that
// entry has no transcriptions, the other editions' section for the language
// supplies them. An entry read from another language's edition (en.wikt's
// "== Welsh ==") is marked edition: "<code>".
function parseWiktionaryFetch(stdout, langCode) {
  var editions = editionsFor(langCode)
  var fetched = editions.length > 1 ? splitMarkedFetch(stdout) : null
  if (!fetched) return parseResponse(stdout, langCode)
  var lang = String(langCode || "").toLowerCase()

  var chosen = null, chosenEdition = "", firstFailure = null
  var refused = 0
  for (var i = 0; i < editions.length && !chosen; i++) {
    var got = fromEdition(fetched, editions[i])
    if (got.status === 429) refused++
    var r = parseResponse(got.body, lang, editions[i])
    if (r.ok) { chosen = r; chosenEdition = editions[i] }
    else if (!firstFailure || (firstFailure.kind !== "notfound" && r.kind === "notfound")) firstFailure = r
  }
  // No edition said "not found": if Wiktionary refused any of them, say so
  // rather than reporting a word it never got to look up.
  if (!chosen && refused > 0 && !(firstFailure && firstFailure.kind === "notfound")) {
    return { ok: false, kind: "ratelimited", error: "Wiktionary is limiting requests; try again in a few seconds" }
  }
  if (!chosen) return firstFailure || { ok: false, kind: "empty", error: "no entry returned" }

  if (chosenEdition !== lang) chosen.entry.edition = chosenEdition
  if (!entryPhonetics(chosen.entry).length) {
    for (var j = 0; j < editions.length; j++) {
      if (editions[j] === chosenEdition) continue
      var extra = wiktPhoneticsFromResponse(fromEdition(fetched, editions[j]).body, lang)
      if (extra.length) {
        chosen.entry.phonetics = extra
        chosen.entry.phonetic = extra[0].text
        break
      }
    }
  }
  return chosen
}

// ---- Response parsing & normalisation ----
//
// Turns raw API response text (or legacy Free Dictionary JSON) into the
// canonical { word, phonetic, audioUrl, source, language, meanings } shape.
// The Wiktionary branch delegates the heavy lifting to the extract parser
// below; the Free Dictionary branch normalises in place.
// `edition` (optional) is the Wiktionary edition the response came from when
// it isn't the language's own (en.wikt read for Welsh): see
// parseWiktionaryWikitext.
function parseResponse(raw, langCode, edition) {
  var text = String(raw || "").trim()
  if (text === "") {
    return { ok: false, kind: "empty", error: "empty response" }
  }
  var data = null
  try {
    data = JSON.parse(text)
  } catch (e) {
    return { ok: false, kind: "invalid", error: "could not parse response" }
  }
  if (!data || typeof data !== "object") {
    return { ok: false, kind: "invalid", error: "could not parse response" }
  }

  // Wiktionary envelope: { query: { pages: { "<id>": { ... } } } }
  if (data.query && data.query.pages && typeof data.query.pages === "object") {
    var pages = data.query.pages
    var pageIds = Object.keys(pages)
    if (pageIds.length === 0) {
      return { ok: false, kind: "empty", error: "no entry returned" }
    }
    var page = pages[pageIds[0]]
    if (!page || page.missing !== undefined) {
      return {
        ok: false,
        kind: "notfound",
        error: "no entry for \"" + (page && page.title ? page.title : "word") + "\""
      }
    }
    var extract = page.extract != null ? String(page.extract).trim() : ""
    if (extract === "") {
      return { ok: false, kind: "empty", error: "no extract returned" }
    }
    var entry = normalizeEntry(page, langCode, edition)
    if (!entry) return { ok: false, kind: "empty", error: "no entry returned" }
    return { ok: true, entry: entry, variants: pageIds.length }
  }

  // Free Dictionary legacy shapes — preserved so rollback is a one-line
  // change. The legacy Free Dictionary used a top-level JSON array of
  // entries with `title`/`message` for not-found responses.
  if (!Array.isArray(data) && data.title && data.message) {
    return {
      ok: false,
      kind: "notfound",
      error: String(data.message),
      hint: data.resolution ? String(data.resolution) : ""
    }
  }
  if (!Array.isArray(data) || data.length === 0) {
    return { ok: false, kind: "empty", error: "no entry returned" }
  }

  var legacyEntry = normalizeEntry(data[0], langCode)
  if (!legacyEntry) return { ok: false, kind: "empty", error: "no entry returned" }
  return { ok: true, entry: legacyEntry, variants: data.length }
}

// Normalize one entry into the shape the panel renders. Drops anything that
// isn't a primitive string/array; the API occasionally returns nulls.
//
// Two shapes accepted:
//   - Wiktionary page: { title, extract, ... }
//     The extract is plain text with the MediaWiki `=`/`==`/`===` section
//     markers preserved. parseWiktionaryWikitext walks it tree-wise
//     (language → parts-of-speech → defs) and emits a clean structured
//     entry — see that function below for the section parser.
//   - Free Dictionary entry: { word, phonetic, phonetics, meanings, ... }
//     Existing logic.
function normalizeEntry(raw, langCode, edition) {
  if (!raw || typeof raw !== "object") return null

  // Wiktionary branch.
  if (raw.extract != null) {
    var word = String(raw.title || "").trim()
    if (word === "") return null
    return parseWiktionaryWikitext(word, raw.extract, langCode, edition)
  }

  // Free Dictionary branch.
  var word = String(raw.word || "").trim()
  if (word === "") return null

  var phonetic = String(raw.phonetic || "").trim()
  if (phonetic === "" && Array.isArray(raw.phonetics)) {
    for (var i = 0; i < raw.phonetics.length; i++) {
      var p = raw.phonetics[i]
      if (p && typeof p === "object" && p.text) {
        phonetic = String(p.text).trim()
        if (phonetic !== "") break
      }
    }
  }

  var audioUrl = ""
  if (Array.isArray(raw.phonetics)) {
    for (var j = 0; j < raw.phonetics.length; j++) {
      var ph = raw.phonetics[j]
      if (ph && typeof ph === "object" && ph.audio && String(ph.audio).trim() !== "") {
        audioUrl = String(ph.audio).trim()
        break
      }
    }
  }

  var meanings = []
  if (Array.isArray(raw.meanings)) {
    for (var k = 0; k < raw.meanings.length; k++) {
      var m = normalizeMeaning(raw.meanings[k])
      if (m) meanings.push(m)
    }
  }

  if (meanings.length === 0) return null

  return {
    word: word,
    phonetic: phonetic,
    audioUrl: audioUrl,
    source: "dictionaryapi",
    meanings: meanings
  }
}

function normalizeMeaning(raw) {
  if (!raw || typeof raw !== "object") return null
  var pos = String(raw.partOfSpeech || "").trim()
  if (pos === "") return null

  var defs = []
  if (Array.isArray(raw.definitions)) {
    for (var i = 0; i < raw.definitions.length; i++) {
      var d = normalizeDefinition(raw.definitions[i])
      if (d) defs.push(d)
    }
  }

  if (defs.length === 0) return null

  return {
    partOfSpeech: pos,
    definitions: defs,
    synonyms: stringList(raw.synonyms),
    antonyms: stringList(raw.antonyms)
  }
}

function normalizeDefinition(raw) {
  if (!raw || typeof raw !== "object") return null
  var text = String(raw.definition || "").trim()
  if (text === "") return null
  return {
    definition: text,
    example: raw.example ? String(raw.example).trim() : "",
    synonyms: stringList(raw.synonyms),
    antonyms: stringList(raw.antonyms)
  }
}

function stringList(value) {
  if (!Array.isArray(value)) return []
  var out = []
  for (var i = 0; i < value.length; i++) {
    var s = String(value[i] || "").trim()
    if (s !== "") out.push(s)
  }
  return out
}

// ---- Wiktionary extract parser ----
//
// The extracts endpoint returns plain text with the MediaWiki section
// markers left in: `==` for language, `===` for major subsections
// inside a language (Pronunciation, Etymology, parts of speech), and
// `====` for sub-subsections — often useful, since for words with
// multiple etymologies the parts-of-speech sit at level 4
// (`set`'s `Verb` under `Etymology 1`, for example). explaintext=1
// already strips templates and formatting; what we have to do is
// structural: turn this:
//
//   == English ==
//   === Etymology 1 ===
//   ==== Noun ====
//   apple (plural apples)
//   A common, round fruit...
//
// into:
//
//   { partOfSpeech: "noun", definitions: [{ definition: "A common, round fruit..." }] }

function parseSections(text) {
  text = String(text || "").replace(/\r\n/g, "\n").replace(/^\uFEFF/, "")
  var root = { level: 1, title: "", body: "", children: [] }
  var stack = [root]
  var lines = text.split("\n")
  for (var i = 0; i < lines.length; i++) {
    var m = /^(={2,5})\s*([^{}=\n][^{}=\n]*?)\s*\1\s*$/.exec(lines[i])
    if (m) {
      var lvl = m[1].length
      while (stack.length > 1 && stack[stack.length - 1].level >= lvl) stack.pop()
      var sec = { level: lvl, title: String(m[2]).trim(), body: "", children: [] }
      stack[stack.length - 1].children.push(sec)
      stack.push(sec)
    } else if (stack.length > 1) {
      var top = stack[stack.length - 1]
      top.body += (top.body ? "\n" : "") + lines[i]
    }
  }
  return root.children
}

function stripInlineHeaders(text) {
  return String(text || "").replace(/^={2,}[^\n=].{0,80}?={2,}\s*$/gm, "").trim()
}

var WIKT_POS_KEYS = {
  noun: 1, verb: 1, adjective: 1, adj: 1, adverb: 1, adv: 1,
  pronoun: 1, preposition: 1, postposition: 1, particle: 1,
  interjection: 1, conjunction: 1, determiner: 1, article: 1,
  numeral: 1, contraction: 1, letter: 1, symbol: 1, initialism: 1,
  prefix: 1, suffix: 1, infix: 1, circumfix: 1, "combining form": 1,
  phrase: 1, idiom: 1, proverb: 1, clause: 1, predicative: 1,
  "auxiliary verb": 1, "modal verb": 1, "proper noun": 1, name: 1,
  ordinal: 1, cardinal: 1, gerund: 1, participle: 1, infinitive: 1
}
var WIKT_SKIP_DROP = {
  translations: 1, "derived terms": 1, "related terms": 1,
  descendants: 1, references: 1, "further reading": 1,
  anagrams: 1, conjugation: 1, declension: 1, inflection: 1,
  "see also": 1, "external links": 1, quotations: 1,
  homophones: 1, hyponyms: 1, hypernyms: 1,
  meronyms: 1, holonyms: 1, troponyms: 1,
  "coordinate terms": 1, "alternative forms": 1,
  synonyms: 1, antonyms: 1, "usage notes": 1
}

// Lowercased section title as a parser key: a trailing "(...)" qualifier is
// dropped (cy.wikt's "Enw (Cyflwr)") and the edition's sectionNames map, if
// it has one, translates native titles to the English keys used below.
function wiktSectionKey(title, langCode) {
  var key = String(title || "").toLowerCase().trim()
  var l = LANG_BY_VALUE[String(langCode || "").toLowerCase()]
  var names = l && l.sectionNames
  if (!names) return key
  if (names[key]) return names[key]
  var bare = key.replace(/\s*\([^)]*\)\s*$/, "")
  return names[bare] || bare
}

function wiktCanonicalPos(t) {
  if (t === "adj") return "adjective"
  if (t === "adv") return "adverb"
  if (t === "auxiliary verb" || t === "modal verb" || t === "gerund" ||
      t === "participle" || t === "infinitive") return "verb"
  if (t === "proper noun" || t === "name") return "noun"
  return t
}

function wiktExtractIpa(body, langCode) {
  var m = /IPA[^:\n]*:\s*\/([^\n/]+)\//.exec(body)
  if (m) return "/" + m[1] + "/"
  var m2 = /IPA[^:\n]*:\s*\[([^\n\]]+)\]/.exec(body)
  if (m2) return "[" + m2[1] + "]"
  // Editions flagged bareIpa (cy.wikt) give the transcription without an
  // "IPA:" label, sometimes after a region ("yn y Gogledd: /daɨ̯/"); the
  // section is Pronunciation, so its first /.../ is the transcription.
  // Opt-in, because elsewhere an unlabelled /.../ can be audio or rhymes.
  var l = LANG_BY_VALUE[String(langCode || "").toLowerCase()]
  if (l && l.bareIpa) {
    var m3 = /\/([^\s\/][^\n\/]*)\//.exec(String(body || ""))
    if (m3) return "/" + m3[1] + "/"
  }
  return ""
}

// Every transcription in a Pronunciation section, with the accent or region
// it belongs to, in page order:
//   "(General American) IPA(key): /hɛˈloʊ/, /hə-/, /ˈhɛloʊ/"
//     → { text: "/hɛˈloʊ/", label: "General American" }, { text: "/ˈhɛloʊ/", ... }
//   "yn y Gogledd: /daɨ̯/"   (bareIpa editions such as cy)
//     → { text: "/daɨ̯/", label: "yn y Gogledd" }
// A line with no accent/region that gives both kinds of transcription
// ("IPA(key): /ˈəsɡɔl/, [ˈəskɔl]") labels them "phonemic" (/.../, the
// sounds in the abstract) and "phonetic" ([...], how they're realised).
// Partial forms that only make sense beside a full one ("/hə-/", "[-ma-]")
// are left out, as are lines without "IPA" (Rhymes, enPR, audio) unless the
// edition is bareIpa. Duplicates are dropped; at most 8 are kept.
var WIKT_MAX_IPAS = 8

function wiktExtractIpas(body, langCode) {
  var l = LANG_BY_VALUE[String(langCode || "").toLowerCase()]
  var bare = !!(l && l.bareIpa)
  var lines = String(body || "").split("\n")
  var out = []
  var seen = {}
  for (var i = 0; i < lines.length && out.length < WIKT_MAX_IPAS; i++) {
    var line = lines[i]
    var ipaAt = line.search(/IPA[^:\n]*:/)
    var label = "", rest = ""
    if (ipaAt >= 0) {
      label = line.substring(0, ipaAt)
      rest = line.substring(line.indexOf(":", ipaAt) + 1)
    } else if (bare) {
      var colon = line.indexOf(":")
      var slash = line.search(/[\/\[]/)
      if (colon >= 0 && (slash < 0 || colon < slash)) {
        label = line.substring(0, colon)
        rest = line.substring(colon + 1)
      } else {
        rest = line
      }
    } else {
      continue
    }
    label = label.trim().replace(/^\((.*)\)$/, "$1").trim()
    var re = /\/([^\s\/][^\n\/]*)\/|\[([^\n\]]+)\]/g
    var m
    var lineItems = []
    while ((m = re.exec(rest)) && out.length + lineItems.length < WIKT_MAX_IPAS) {
      var inner = (m[1] !== undefined ? m[1] : m[2]).trim()
      if (!inner || inner.charAt(0) === "-" || inner.charAt(inner.length - 1) === "-") continue
      var text = m[1] !== undefined ? "/" + inner + "/" : "[" + inner + "]"
      if (seen[text]) continue
      seen[text] = true
      lineItems.push({ text: text, label: label })
    }
    if (label === "") {
      var hasPhonemic = false, hasPhonetic = false
      for (var k = 0; k < lineItems.length; k++) {
        if (lineItems[k].text.charAt(0) === "/") hasPhonemic = true
        else hasPhonetic = true
      }
      if (hasPhonemic && hasPhonetic) {
        for (var n = 0; n < lineItems.length; n++)
          lineItems[n].label = lineItems[n].text.charAt(0) === "/" ? "phonemic" : "phonetic"
      }
    }
    for (var q = 0; q < lineItems.length; q++) out.push(lineItems[q])
  }
  return out
}

// The entry's transcriptions as [{ text, label }]: its phonetics list when it
// has one (Wiktionary), else its single phonetic (Webster, Free Dictionary).
function entryPhonetics(entry) {
  if (!entry || typeof entry !== "object") return []
  if (Array.isArray(entry.phonetics) && entry.phonetics.length) {
    var list = []
    for (var i = 0; i < entry.phonetics.length; i++) {
      var p = entry.phonetics[i]
      var t = p && String(p.text || "").trim()
      if (t) list.push({ text: t, label: String(p.label || "").trim() })
    }
    if (list.length) return list
  }
  var single = String(entry.phonetic || "").trim()
  return single ? [{ text: single, label: "" }] : []
}

function wiktIsInflectionLine(line, headword) {
  if (!line || line.indexOf("(") < 0) return false
  var openIdx = line.indexOf("(")
  var closeIdx = line.lastIndexOf(")")
  if (openIdx < 0 || closeIdx < 0 || closeIdx !== line.length - 1) return false
  var head = line.substring(0, openIdx).trim().toLowerCase()
  var annot = line.substring(openIdx + 1, closeIdx)
  if (!head || !annot) return false
  var heads = head.split(/[,\s]+/).filter(Boolean)
  if (!heads.length) return null
  var hw = String(headword || "").trim().toLowerCase()
  var headOK = true
  for (var i = 0; i < heads.length; i++) {
    var p = heads[i]
    if (p === hw || p === hw + "s" || p === hw + "es") continue
    if (/^[a-z]+'$/.test(p)) continue
    if (/^[a-z]+$/.test(p)) continue
    headOK = false
    break
  }
  if (!headOK) return false
  return /third-person|present participle|simple past|past participle|plural|comparative|superlative|diminutive|feminine|masculine|neuter|genitive|nominative|accusative|dative|ablative|not comparable|UK|US|dialectal|imperative|auxiliary|conjugation|^by$|predicative/i.test(annot)
}

// minLength (default 8) drops label/attribution debris; a foreign-language
// section on another edition (en.wikt's Welsh) passes 2, since its glosses
// are often one short word ("school", "dog").
function wiktExtractDefs(headword, body, minLength) {
  var minLen = minLength > 0 ? minLength : 8
  var t = stripInlineHeaders(String(body || "").replace(/\s+$/, "").trim())
  if (!t) return []
  var blocks = t.split(/\n\s*\n/)

  if (blocks.length) {
    var first = blocks[0]
    var fLines = first.split("\n")
    if (fLines.length === 1) {
      var stripped = fLines[0].replace(/[^a-zA-Z\s,]/g, "").trim().toLowerCase()
      var hw = String(headword || "").trim().toLowerCase()
      var parts = stripped.split(/[,\s]+/).filter(Boolean)
      var headMatch = parts.length > 0
      for (var i = 0; i < parts.length && headMatch; i++) {
        var p = parts[i]
        if (p === hw || p === hw + "s" || p === hw + "es") continue
        if (/^[a-z]+'$/.test(p)) continue
        if (/^[a-z]+$/.test(p)) continue
        headMatch = false
      }
      if (headMatch || wiktIsInflectionLine(first, headword)) blocks.shift()
    }
  }

  var skipRE = /^\s*(Synonyms?|Antonyms?|Coordinate terms?|Related terms?|Derived terms?|For more quotations using this term|Usage notes|See also|External links|Trivia|Footnotes|Source|Notes|History|Compare|Quotations|Anagram)/i
  var attrStartRE = /^(?:[12]\d{3}|January|February|March|April|May|June|July|August|September|October|November|December|c\.|circa|ca\.)\b/
  var onlyLabelRE = /^\([A-Za-z][A-Za-z ,]*\)\s*$/
  var numberRangeRE = /^\d+\s*-\s*\d+,\s*\d/

  var defs = []
  function emit(text) {
    var s = String(text || "").replace(/\s+$/, "").trim()
    if (!s) return
    if (/^\[[^\]]+\]\s*$/.test(s)) return
    if (attrStartRE.test(s)) return
    if (onlyLabelRE.test(s)) return
    if (numberRangeRE.test(s)) return
    if (s.length < minLen) return
    defs.push({ definition: s, example: "", synonyms: [], antonyms: [] })
  }

  for (var i = 0; i < blocks.length; i++) {
    var block = blocks[i].trim()
    if (!block) continue
    if (/^Alternative forms\s+of\s+/i.test(block)) continue
    var bLines = block.split("\n")
    for (var j = 0; j < bLines.length; j++) {
      var line = bLines[j].replace(/\s+$/, "").trim()
      if (!line) continue
      if (skipRE.test(line)) continue
      if (line.charAt(0) === "*") line = line.substring(1).trim()
      if (attrStartRE.test(line)) {
        if (j + 1 < bLines.length) {
          var next = bLines[j + 1].replace(/\s+$/, "").trim()
          if (next && !skipRE.test(next) && !attrStartRE.test(next) &&
              !onlyLabelRE.test(next) && next.length >= 12) {
            emit(line + " — " + next)
            j++
          }
        }
        continue
      }
      emit(line)
    }
  }
  return defs
}

// The page's level-2 sections for this language: matched by the edition's
// native heading (wikiName, "Cymraeg") or the English label ("Welsh", as
// en.wikt writes it). Every match, since a page can repeat its heading.
// Without a match the first level-2 section stands in, unless `strict` (used
// for another edition's page, where the first section is another language).
function wiktLanguageSections(top, target, strict) {
  var targetName = langWikiName(target).toLowerCase()
  var labelLower = langLabel(target).toLowerCase()
  var found = []
  for (var i = 0; i < top.length; i++) {
    var t = top[i]
    if (t.level !== 2) continue
    var titleLower = t.title.toLowerCase()
    if (titleLower === targetName || titleLower === labelLower) found.push(t)
  }
  if (!found.length && !strict) {
    for (var j = 0; j < top.length; j++) {
      if (top[j].level === 2) { found.push(top[j]); break }
    }
  }
  return found
}

// Transcriptions from a raw Wiktionary response's section for this language,
// regardless of whether its definitions parse; [] if there is none. Strict:
// meant for another edition's page.
function wiktPhoneticsFromResponse(raw, langCode) {
  var data = null
  try { data = JSON.parse(String(raw || "")) } catch (e) { return [] }
  var pages = data && data.query && data.query.pages
  if (!pages || typeof pages !== "object") return []
  var page = pages[Object.keys(pages)[0]]
  if (!page || page.extract == null) return []
  var target = String(langCode || defaultLanguage()).toLowerCase()
  var sections = wiktLanguageSections(parseSections(page.extract), target, true)
  var out = [], seen = {}
  function walk(node) {
    if (wiktSectionKey(node.title, target) === "pronunciation") {
      var found = wiktExtractIpas(node.body, target)
      for (var i = 0; i < found.length && out.length < WIKT_MAX_IPAS; i++) {
        if (seen[found[i].text]) continue
        seen[found[i].text] = true
        out.push(found[i])
      }
    }
    for (var c = 0; c < node.children.length; c++) walk(node.children[c])
  }
  for (var s = 0; s < sections.length; s++) walk(sections[s])
  return out
}

function parseWiktionaryWikitext(headword, rawText, langCode, edition) {
  var top = parseSections(rawText)
  if (!top.length) return null

  // Prefer "== English ==". Fallback to the first level-2 (e.g. a word
  // Pick the language section for this lookup. Wiktionary renders the
  // section heading in the edition's native script — "ภาษาไทย" on
  // th.wiktionary, "日本語" on ja.wiktionary, "English" on en.wiktionary
  // — so we match against LANG_BY_VALUE's `wikiName` rather than the
  // English label. If that misses (e.g. wiktionary changed their naming
  // convention) we fall back to the first level-2 section.
  var target = String(langCode || defaultLanguage()).toLowerCase()
  // Read on another edition's page (en.wikt for Welsh): the section must be
  // there by name, and one-word glosses count.
  var foreign = !!edition && String(edition).toLowerCase() !== target
  // Every matching section, not just the first: a page can repeat its
  // language heading (cy.wikt's "ysgol" has two "== Cymraeg ==" blocks and
  // only the second carries a part of speech).
  var langSections = wiktLanguageSections(top, target, foreign)
  if (!langSections.length) return null
  var minDef = foreign ? 2 : 8

  // Strict mode for English (where POS names map to known keys). Loose
  // mode elsewhere: any level-3 subsection whose body has real defs is
  // surfaced with its raw title as the part-of-speech — useful until
  // we accumulate per-language POS dictionaries (Thai/Japanese/etc.).
  var loose = target !== "en"

  var meanings = []
  var phonetic = ""
  var phonetics = []
  var seenIpa = {}

  function visit(node) {
    var key = wiktSectionKey(node.title, target)
    var keyBase = key.replace(/\s+\d+$/, "")
    if (key === "pronunciation") {
      phonetic = wiktExtractIpa(node.body, target) || phonetic
      var found = wiktExtractIpas(node.body, target)
      for (var f = 0; f < found.length && phonetics.length < WIKT_MAX_IPAS; f++) {
        if (seenIpa[found[f].text]) continue
        seenIpa[found[f].text] = true
        phonetics.push(found[f])
      }
      return
    }
    if (key === "etymology" || keyBase === "etymology") {
      for (var i = 0; i < node.children.length; i++) visit(node.children[i])
      return
    }
    if (WIKT_SKIP_DROP[key]) return
    if (WIKT_POS_KEYS[key]) {
      var defs = wiktExtractDefs(headword, node.body, minDef)
      if (defs.length) {
        meanings.push({
          partOfSpeech: wiktCanonicalPos(key),
          definitions: defs,
          synonyms: [],
          antonyms: []
        })
      }
      return
    }
    if (loose && node.level === 3) {
      var looseDefs = wiktExtractDefs(headword, node.body, minDef)
      if (looseDefs.length && node.title.trim().length > 0 && node.title.trim().length < 30) {
        meanings.push({
          partOfSpeech: node.title.trim(),
          definitions: looseDefs,
          synonyms: [],
          antonyms: []
        })
        return
      }
    }
    for (var i = 0; i < node.children.length; i++) visit(node.children[i])
  }

  for (var s = 0; s < langSections.length; s++) {
    for (var i = 0; i < langSections[s].children.length; i++) visit(langSections[s].children[i])
  }

  if (!meanings.length) return null
  return {
    word: String(headword || "").trim(),
    phonetic: phonetic,      // unchanged: the last Pronunciation section's
    phonetics: phonetics,    // every transcription, in page order
    audioUrl: "",
    source: "wiktionary",
    language: target,
    meanings: meanings
  }
}

// ---- Display helpers ----
//
// Pure formatting functions that turn parsed entry data into short
// UI labels. No I/O, no side effects.

// Short status line for the hero label under the search box.
function summaryLabel(entry) {
  if (!entry || !entry.meanings) return ""
  var pos = []
  for (var i = 0; i < entry.meanings.length; i++) {
    if (entry.meanings[i] && entry.meanings[i].partOfSpeech) {
      pos.push(entry.meanings[i].partOfSpeech)
    }
  }
  return pos.join(" · ")
}

// Display label for the data source, surfaced as a small muted tag in the
// panel header. Empty when the entry doesn't carry a source field.
function sourceLabel(entry) {
  if (!entry || !entry.source) return ""
  if (entry.source === "wiktionary") return entry.edition ? "Wiktionary (" + langLabel(entry.edition) + ")" : "Wiktionary"
  if (entry.source === "dictionaryapi") return "Free Dictionary"
  if (entry.source === "webster1913") return "Webster's 1913"
  return String(entry.source)
}

// ---- Fuzzy match ----
//
// The Free Dictionary API returns 404 for anything not exactly in its index,
// so a misspelled query gets nothing. We compile a local wordlist (Google
// 10K, lowercase, deduped) and compute Levenshtein distance against the
// input to surface "did you mean?" candidates.
//
// Sizing notes:
//   - 10K words × ~5 letters each → ~50ms for an exhaustive scan on first
//     run in the QML engine. Subsequent runs hit the same hot path. If this
//     shows up in a profile the obvious prefilter is the first-letter and
//     length-difference checks below.
//   - We only emit candidates within edit distance 2 of the input; the
//     normalized score (distance / max length) is what decides confidence.
//
// Return shape:
//   { autoMatch: "hello", alternatives: [] }           — single clear winner
//   { autoMatch: null,   alternatives: [..., ] }      — reviewable alternatives
//   { autoMatch: null,   alternatives: [] }            — nothing within threshold

// Levenshtein edit distance. Two rolling rows, no allocations past the
// initial buffer; the smaller string drives the inner loop so the cost
// is O(|a| · |b|) with |b| ≤ |a|.
function levenshtein(a, b) {
  if (a === b) return 0
  var al = a.length, bl = b.length
  if (al === 0) return bl
  if (bl === 0) return al
  // Make sure v1 is the shorter side to keep work bounded.
  if (al < bl) {
    var tmp = a; a = b; b = tmp
    var tlen = al; al = bl; bl = tlen
  }
  var v0 = []; var v1 = []
  for (var i = 0; i <= bl; i++) v0[i] = i
  for (var i = 0; i < al; i++) {
    v1[0] = i + 1
    var ai = a.charCodeAt(i)
    for (var j = 0; j < bl; j++) {
      var cost = ai === b.charCodeAt(j) ? 0 : 1
      // min of: insert (v1[j]+1), delete (v0[j+1]+1), substitute (v0[j]+cost)
      var ins = v1[j] + 1
      var del = v0[j + 1] + 1
      var sub = v0[j] + cost
      var m = ins < del ? ins : del
      if (sub < m) m = sub
      v1[j + 1] = m
    }
    var swap = v0; v0 = v1; v1 = swap
  }
  return v0[bl]
}


// English wordlist for fuzzy matching. Loaded from the standalone wordlist.js
// file and injected via setWordlist() at panel init time. The list is not
// inlined here to keep this file focused on logic.
var _WORDLIST = []

function setWordlist(list) {
  if (Array.isArray(list)) _WORDLIST = list
}

var AUTO_MATCH_MAX_NORMALIZED = 0.22    // ("helllo" -> "hello" = 0.14, well under)
var ALTERNATIVES_MAX_NORMALIZED = 0.40   // distance / max length
var ALTERNATIVES_DISTANCE_LIMIT = 3     // hard cap on raw edits
var AUTO_MATCH_GAP = 0.08                // next candidate must trail by at least this much in score
var ALTERNATIVES_TO_SHOW = 3

function fuzzyMatch(rawQuery) {
  var query = String(rawQuery || "").toLowerCase().trim()
  // Drop anything that isn't a letter — the API path encodes the same query
  // verbatim, but for suggestions we only want word-shaped strings.
  var q = ""
  for (var i = 0; i < query.length; i++) {
    var ch = query.charCodeAt(i)
    if ((ch >= 97 && ch <= 122) ||
        ch === 0xe9 || ch === 0xe8 || ch === 0xea || ch === 0xeb ||
        ch === 0xe0 || ch === 0xe2 || ch === 0xee || ch === 0xef ||
        ch === 0xf1) {
      q += query[i]
    }
  }
  if (q.length < 2) return { autoMatch: null, alternatives: [] }

  var qlen = q.length
  var results = []
  for (var k = 0; k < _WORDLIST.length; k++) {
    var w = _WORDLIST[k]
    var wlen = w.length
    // First-letter and length prefilters. Length diff is loose here;
    // the score below penalizes large gaps all the same.
    if (w.charAt(0) !== q.charAt(0)) continue
    if (Math.abs(wlen - qlen) > ALTERNATIVES_DISTANCE_LIMIT) continue
    var d = levenshtein(q, w)
    if (d > ALTERNATIVES_DISTANCE_LIMIT) continue
    // Normalized score: 0 = identical, larger = worse. The longest-side
    // length is the denom so a 1-edit typo on a 12-letter word scores
    // better than the same typo on a 3-letter word.
    var score = d / Math.max(qlen, wlen)
    results.push({ word: w, distance: d, score: score })
  }

  // Sort by score (best = smallest), then by absolute distance, then by
  // closer-length match, then alphabetical as a stable final tiebreak.
  results.sort(function (a, b) {
    if (a.score !== b.score) return a.score - b.score
    if (a.distance !== b.distance) return a.distance - b.distance
    var ad = Math.abs(a.word.length - qlen)
    var bd = Math.abs(b.word.length - qlen)
    if (ad !== bd) return ad - bd
    if (a.word < b.word) return -1
    if (a.word > b.word) return 1
    return 0
  })

  // Tally inside the candidate-quality threshold. Outside it the words
  // are too distant to be a useful typo correction.
  var inBand = []
  for (var r = 0; r < results.length; r++) {
    if (results[r].score > ALTERNATIVES_MAX_NORMALIZED) break
    inBand.push(results[r])
  }

  if (inBand.length === 0) return { autoMatch: null, alternatives: [] }

  var top = inBand[0]
  var autoOk = top.score <= AUTO_MATCH_MAX_NORMALIZED &&
               (inBand.length === 1 ||
                (inBand[1].score - top.score) >= AUTO_MATCH_GAP)
  if (autoOk) return { autoMatch: top.word, alternatives: [] }

  // Ambiguous — surface the top alternatives so the user can pick one.
  var alts = []
  for (var n = 0; n < inBand.length && n < ALTERNATIVES_TO_SHOW; n++) {
    alts.push(inBand[n].word)
  }
  return { autoMatch: null, alternatives: alts }
}

// Typo recovery for a failed lookup, or null when there is none to offer.
// The bundled wordlist is English, so only English lookups get it: for
// another language it would "correct" real words into English ones (Welsh
// "meddal" → "medal"). A correction to the word that just failed is no
// correction (fuzzyMatch("thinking") is "thinking"), and offering it would
// look the same word up again.
var WORDLIST_LANGUAGE = "en"

function recoveryFor(rawQuery, langCode) {
  if (String(langCode || defaultLanguage()).toLowerCase() !== WORDLIST_LANGUAGE) return null
  var fuzzy = fuzzyMatch(rawQuery)
  var same = normalizeQuery(rawQuery).toLowerCase()
  var auto = fuzzy.autoMatch && fuzzy.autoMatch.toLowerCase() !== same ? fuzzy.autoMatch : null
  var alts = fuzzy.alternatives.filter(function (w) { return w.toLowerCase() !== same })
  return auto || alts.length ? { autoMatch: auto, alternatives: auto ? [] : alts } : null
}

// ---- Dictionary adapters ----
//
// Every dictionary source is an adapter — a plain object with a uniform
// interface:
//
//   {
//     id: "webster1913",                  // stable id, used in logs/tests
//     label: "Webster's 1913",            // human label (panel source tag)
//     languages: ["en"],                  // language values it can serve
//     argsFor: function (word, lang),     // argv for the QML Process ([] = skip)
//     parse: function (stdout, word, lang)
//                                          // -> {ok:true, entry} | {ok:false, kind, error}
//   }
//
// adaptersFor(lang) returns the ordered chain for a language. Panel.qml
// tries the chain in order and takes the first ok result; any other result
// (notfound, empty, invalid, or a process failure) advances to the next
// adapter. When the chain is exhausted the panel falls back to the existing
// fuzzy-recovery / notfound UI.
//
// Adding a future source is a new adapter object plus one line in ADAPTERS —
// the lookup flow itself never changes.

// Base directory of the bundled offline data (data/webster), injected from
// QML at startup via setDataDir() — same pattern as setWordlist(). Empty
// means no local data available; the local adapter then yields no argv and
// the chain skips straight to the network.
var _DATA_DIR = ""

function setDataDir(dir) {
  _DATA_DIR = String(dir || "")
}

// Normalize a lookup word to the key scheme scripts/build-webster.py used:
// lowercased, whitespace collapsed.
function websterKey(word) {
  return String(word || "").trim().toLowerCase().replace(/\s+/g, " ")
}

// Bucket file for a normalized key: first letter a-z, else "other".
function websterBucket(key) {
  var c = String(key || "").charAt(0)
  return (c >= "a" && c <= "z") ? c : "other"
}

// Map GCIDE part-of-speech abbreviations to the canonical labels the panel
// renders. Unknown values pass through raw (loose mode), matching the
// Wiktionary parser's treatment of unlisted languages.
function websterCanonicalPos(raw) {
  var p = String(raw || "").trim().toLowerCase().replace(/\./g, " ").replace(/\s+/g, " ").trim()
  if (p === "") return ""
  if (p === "n" || p === "prop n" || p === "proper n") return "noun"
  if (p === "a") return "adjective"
  if (p === "adv") return "adverb"
  if (p === "prep" || p === "preposition") return "preposition"
  if (p === "pron" || p === "pronoun") return "pronoun"
  if (p === "conj" || p === "conjunction") return "conjunction"
  if (p === "interj" || p === "interjection") return "interjection"
  // "particle" contains "article" — match the whole word, not a substring.
  if (p === "art" || p === "article" || p.slice(-8) === " article") return "article"
  if (p === "v" || p.charAt(0) === "v" && (p.charAt(1) === " " || p.length === 1)) return "verb"
  return String(raw || "").trim()
}

// Parse the stdout of the webster1913 adapter's gzip process: the whole
// letter-bucket JSON, from which we pull the single headword entry and
// shape it into the canonical entry the panel renders.
function parseWebsterJson(stdout, word) {
  var text = String(stdout || "").trim()
  if (text === "") {
    return { ok: false, kind: "empty", error: "empty dictionary data" }
  }
  var data = null
  try {
    data = JSON.parse(text)
  } catch (e) {
    return { ok: false, kind: "invalid", error: "could not parse dictionary data" }
  }
  if (!data || typeof data !== "object") {
    return { ok: false, kind: "invalid", error: "could not parse dictionary data" }
  }
  var key = websterKey(word)
  var raw = data[key]
  if (!raw || typeof raw !== "object") {
    return { ok: false, kind: "notfound", error: "no entry for \"" + String(word || "").trim() + "\"" }
  }

  var meanings = []
  var groups = Array.isArray(raw.pos) ? raw.pos : []
  for (var i = 0; i < groups.length; i++) {
    var g = groups[i]
    if (!Array.isArray(g) || g.length < 2) continue
    var defs = []
    var rawDefs = Array.isArray(g[1]) ? g[1] : []
    for (var j = 0; j < rawDefs.length; j++) {
      var d = String(rawDefs[j] || "").trim()
      if (d !== "") defs.push({ definition: d, example: "", synonyms: [], antonyms: [] })
    }
    if (defs.length === 0) continue
    meanings.push({
      partOfSpeech: websterCanonicalPos(g[0]),
      definitions: defs,
      synonyms: [],
      antonyms: []
    })
  }
  if (meanings.length === 0) {
    return { ok: false, kind: "empty", error: "no entry returned" }
  }

  return {
    ok: true,
    entry: {
      word: String(raw.w || word || "").trim(),
      phonetic: String(raw.pr || "").trim(),
      audioUrl: "",
      source: "webster1913",
      language: "en",
      meanings: meanings
    }
  }
}

var ADAPTER_WEBSTER = {
  id: "webster1913",
  label: "Webster's 1913",
  languages: ["en"],
  argsFor: function (word, lang) {
    var key = websterKey(word)
    if (key === "" || _DATA_DIR === "") return []
    return ["gzip", "-dc", _DATA_DIR + "/" + websterBucket(key) + ".json.gz"]
  },
  parse: function (stdout, word, lang) {
    return parseWebsterJson(stdout, word)
  }
}

var ADAPTER_WIKTIONARY = {
  id: "wiktionary",
  label: "Wiktionary",
  languages: ["*"],
  argsFor: function (word, lang) {
    return lookupArgs(word, lang)
  },
  parse: function (stdout, word, lang) {
    return parseWiktionaryFetch(stdout, lang)
  }
}

// Registry order IS the fallback chain order. English resolves to
// [webster1913, wiktionary] — offline-first with a network fallback;
// every other language resolves to [wiktionary].
var ADAPTERS = [ADAPTER_WEBSTER, ADAPTER_WIKTIONARY]

function adaptersFor(langCode) {
  var lang = String(langCode || defaultLanguage()).trim().toLowerCase() || defaultLanguage()
  var out = []
  for (var i = 0; i < ADAPTERS.length; i++) {
    var a = ADAPTERS[i]
    if (!a || !Array.isArray(a.languages)) continue
    if (a.languages.indexOf("*") >= 0 || a.languages.indexOf(lang) >= 0) out.push(a)
  }
  return out
}

// ---- Clipboard formatting helpers ----
//
// Formats a normalized entry object into clean plain text for clipboard
// copy. Preserves parts of speech, numbered definitions, examples, and
// synonym/antonym lists when present.
function formatEntryText(entry) {
  if (!entry || typeof entry !== "object") return ""
  var word = String(entry.word || "").trim()
  if (word === "") return ""

  var lines = []
  var header = word
  var ipas = entryPhonetics(entry).map(function (p) { return p.text })
  if (ipas.length) header += " " + ipas.join(", ")
  lines.push(header)

  if (Array.isArray(entry.meanings)) {
    for (var i = 0; i < entry.meanings.length; i++) {
      var m = entry.meanings[i]
      if (!m || typeof m !== "object") continue
      var pos = String(m.partOfSpeech || "").trim()
      lines.push("")
      if (pos !== "") lines.push(pos)
      if (Array.isArray(m.definitions)) {
        for (var j = 0; j < m.definitions.length; j++) {
          var d = m.definitions[j]
          if (!d || typeof d !== "object") continue
          var defText = String(d.definition || "").trim()
          if (defText !== "") {
            lines.push((j + 1) + ". " + defText)
          }
          var ex = String(d.example || "").trim()
          if (ex !== "") {
            lines.push("   \"" + ex + "\"")
          }
        }
      }
      var syns = stringList(m.synonyms)
      if (syns.length > 0) {
        lines.push("synonyms: " + syns.join(", "))
      }
      var ants = stringList(m.antonyms)
      if (ants.length > 0) {
        lines.push("antonyms: " + ants.join(", "))
      }
    }
  }

  return lines.join("\n").trim()
}

function formatSingleDefinition(word, partOfSpeech, definition, example) {
  var w = String(word || "").trim()
  var pos = String(partOfSpeech || "").trim()
  var def = String(definition || "").trim()
  var ex = String(example || "").trim()

  if (def === "") return w

  var header = ""
  if (w !== "") {
    header = pos !== "" ? w + " (" + pos + "): " : w + ": "
  } else if (pos !== "") {
    header = "(" + pos + "): "
  }

  var text = header + def
  if (ex !== "") {
    text += "\n\"" + ex + "\""
  }
  return text
}

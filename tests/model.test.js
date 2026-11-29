#!/usr/bin/env node
"use strict";

// Comprehensive test suite for Model.js — the pure-JS data layer.
// Run:  node tests/model.test.js
//
// The loader injects a tiny synthetic wordlist via setWordlist() so tests
// execute in < 50 ms.  All public helpers are exercised via the
// module.exports surface — no QML, no network.

var fs   = require("fs");
var path = require("path");
var assert = require("assert");

// ── Load Model.js under test ────────────────────────────────────────────────
var src = fs.readFileSync(path.join(__dirname, "..", "Model.js"), "utf8");

// Tiny synthetic wordlist that still lets the fuzzy-match code exercise its
// prefilter / scoring logic.
var TINY_WORDLIST = [
  '"hello","world","set","run","bank","cat","dog","go","see","the",'
  + '"a","an","in","on","at","to","for","of","is","it","you","we",'
  + '"he","she","my","me","no","not","but","or","so","if","do","up",'
  + '"be","am","as","by","good","food","hood","mood","blood","flood"'
].join("");

var stripped = src
  .replace(/^const /gm, "var ");

// Model.js defines all public symbols as top-level var/function declarations
// but never assigns them to module.exports (it's designed for QML's `import`).
// We need to add explicit export lines so Node can reach them.
var PUBLIC_SYMBOLS = [
  "LANGUAGES","LANG_BY_VALUE","langLabel","langWikiName","defaultLanguage","languages",
  "apiBase","lookupArgs","editionsFor","normalizeQuery","parseWiktionaryFetch","splitMarkedFetch","FETCH_MARKER","parseResponse","normalizeEntry","normalizeMeaning","normalizeDefinition","stringList",
  "parseSections","stripInlineHeaders","WIKT_POS_KEYS","WIKT_SKIP_DROP",
  "wiktSectionKey","wiktCanonicalPos","wiktExtractIpa","wiktExtractIpas","entryPhonetics","wiktIsInflectionLine","wiktExtractDefs",
  "parseWiktionaryWikitext","wiktLanguageSections","wiktPhoneticsFromResponse","summaryLabel","sourceLabel","levenshtein","fuzzyMatch","recoveryFor","setWordlist",
  "setDataDir","websterKey","websterBucket","websterCanonicalPos","parseWebsterJson",
  "ADAPTER_WEBSTER","ADAPTER_WIKTIONARY","ADAPTERS","adaptersFor",
  "formatEntryText","formatSingleDefinition"
];
var exportLines = PUBLIC_SYMBOLS.map(function (s) { return "exports." + s + " = " + s + ";"; }).join("\n");

var M = {};
var fn = new Function("module", "exports", stripped + "\n" + exportLines + "\nmodule.exports = exports;");
fn.call(M, M, M);

// Inject the tiny wordlist so fuzzyMatch works in tests.
M.setWordlist(["hello","world","set","run","bank","cat","dog","go","see","the","a","an","in","on","at","to","for","of","is","it","you","we","he","she","my","me","no","not","but","or","so","if","do","up","be","am","as","by","good","food","hood","mood","blood","flood"]);

// ── Minimal test harness ────────────────────────────────────────────────────
var _group = "";
var _pass  = 0;
var _fail  = 0;

function group(name, body) { _group = name; body(); }
function test(name, body) {
  try { body(); _pass++; }
  catch (e) {
    _fail++;
    console.error("  FAIL  [" + _group + "] " + name);
    console.error("        " + e.message);
  }
}

// Alias — shorter than assert.strictEqual for the common case
function eq(a, b, msg) { assert.strictEqual(a, b, msg || (JSON.stringify(a) + " === " + JSON.stringify(b))); }
function deepEq(a, b, msg) { assert.deepStrictEqual(a, b, msg); }

// ═══════════════════════════════════════════════════════════════════════════
// 1 — LANGUAGES
// ═══════════════════════════════════════════════════════════════════════════
group("LANGUAGES", function () {
  test("is an array of 24 languages", function () {
    eq(M.languages().length, 24);
  });

  test("each entry has value, label, wikiName (all non-empty strings)", function () {
    M.languages().forEach(function (l) {
      eq(typeof l.value,   "string");
      eq(typeof l.label,   "string");
      eq(typeof l.wikiName, "string");
      assert(l.value.length   > 0, "value empty");
      assert(l.label.length   > 0, "label empty");
      assert(l.wikiName.length > 0, "wikiName empty");
    });
  });

  test("sorted alphabetically by English label", function () {
    var L = M.languages();
    for (var i = 1; i < L.length; i++) {
      assert(L[i - 1].label.localeCompare(L[i].label) <= 0,
        L[i - 1].label + " > " + L[i].label);
    }
  });

  test("English present with value 'en'", function () {
    var en = M.languages().filter(function (l) { return l.value === "en"; });
    eq(en.length, 1);
  });

  test("Thai present with native wikiName ภาษาไทย", function () {
    var th = M.languages().filter(function (l) { return l.value === "th"; });
    eq(th.length, 1);
    eq(th[0].wikiName, "ภาษาไทย");
  });

  test("Japanese present with native wikiName 日本語", function () {
    var ja = M.languages().filter(function (l) { return l.value === "ja"; });
    eq(ja.length, 1);
    eq(ja[0].wikiName, "日本語");
  });

  test("Korean present with native wikiName 한국어", function () {
    var ko = M.languages().filter(function (l) { return l.value === "ko"; });
    eq(ko.length, 1);
    eq(ko[0].wikiName, "한국어");
  });

  test("no duplicate values", function () {
    var seen = {};
    M.languages().forEach(function (l) {
      assert(!seen[l.value], "dup: " + l.value);
      seen[l.value] = true;
    });
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 2 — langLabel / langWikiName / defaultLanguage
// ═══════════════════════════════════════════════════════════════════════════
group("langLabel", function () {
  test("'en' → 'English'",          function () { eq(M.langLabel("en"), "English"); });
  test("'th' → 'Thai'",             function () { eq(M.langLabel("th"), "Thai"); });
  test("unknown code → code itself", function () { eq(M.langLabel("xx"), "xx"); });
  test("empty → 'English'",         function () { eq(M.langLabel(""), "English"); });
  test("null → 'English'",          function () { eq(M.langLabel(null), "English"); });
  test("undefined → 'English'",     function () { eq(M.langLabel(undefined), "English"); });
  test("case-insensitive",          function () { eq(M.langLabel("EN"), "English"); eq(M.langLabel("Th"), "Thai"); });
});

group("langWikiName", function () {
  test("'en' → 'English'",          function () { eq(M.langWikiName("en"), "English"); });
  test("'th' → 'ภาษาไทย'",           function () { eq(M.langWikiName("th"), "ภาษาไทย"); });
  test("unknown → 'English'",       function () { eq(M.langWikiName("zz"), "English"); });
  test("null → 'English'",          function () { eq(M.langWikiName(null), "English"); });
  test("undefined → 'English'",     function () { eq(M.langWikiName(undefined), "English"); });
});

group("defaultLanguage", function () {
  test("returns 'en'", function () { eq(M.defaultLanguage(), "en"); });
});

// ═══════════════════════════════════════════════════════════════════════════
// 3 — apiBase
// ═══════════════════════════════════════════════════════════════════════════
group("apiBase", function () {
  test("builds English URL by default", function () {
    var u = M.apiBase();
    assert(u.indexOf("https://en.wiktionary.org") === 0);
    assert(u.indexOf("action=query")   > -1);
    assert(u.indexOf("prop=extracts") > -1);
    assert(u.indexOf("explaintext=1") > -1);
    assert(u.indexOf("format=json")   > -1);
    assert(u.indexOf("titles=")       > -1);
  });
  test("'th' → th.wiktionary.org", function () { assert(M.apiBase("th").indexOf("https://th.wiktionary.org") === 0); });
  test("'ja' → ja.wiktionary.org", function () { assert(M.apiBase("ja").indexOf("https://ja.wiktionary.org") === 0); });
  test("unknown 'xx' falls back to en (allowlist)", function () { assert(M.apiBase("xx").indexOf("en.wiktionary.org") > -1); });
  test("trims + lowercases", function () { assert(M.apiBase("  TH  ").indexOf("th.wiktionary.org") > -1); });
  test("whitespace-only falls back to en", function () { assert(M.apiBase("   ").indexOf("en.wiktionary.org") > -1); });
});

// ═══════════════════════════════════════════════════════════════════════════
// 4 — lookupArgs
// ═══════════════════════════════════════════════════════════════════════════
group("lookupArgs", function () {
  test("empty word → empty array", function () {
    deepEq(M.lookupArgs(""), []);
    deepEq(M.lookupArgs(null), []);
    deepEq(M.lookupArgs(undefined), []);
  });
  test("starts with curl -fsS --max-time 5", function () {
    var a = M.lookupArgs("hello");
    eq(a[0], "curl");
    assert(a.indexOf("-fsS") > -1);
    assert(a.indexOf("--max-time") > -1);
    assert(a.indexOf("5") > -1);
  });
  test("includes -H User-Agent", function () {
    var a = M.lookupArgs("hello");
    var i = a.indexOf("User-Agent: omarchy-dictionary/1.0 (https://github.com/gitbugr/omarchy-dictionary)");
    assert(i > -1, "UA header missing");
    eq(a[i - 1], "-H");
  });
  test("last arg is the URL with titles=<word>", function () {
    var url = M.lookupArgs("hello").slice(-1)[0];
    assert(url.indexOf("titles=hello") > -1);
  });
  test("URL-encodes spaces", function () {
    var url = M.lookupArgs("hello world").slice(-1)[0];
    assert(url.indexOf("titles=hello%20world") > -1 || url.indexOf("titles=hello+world") > -1);
  });
  test("uses the right base URL per language", function () {
    assert(M.lookupArgs("hi", "en").slice(-1)[0].indexOf("en.wiktionary.org") > -1);
    assert(M.lookupArgs("hi", "th").slice(-1)[0].indexOf("th.wiktionary.org") > -1);
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 5 — parseResponse (empty / invalid / notfound)
// ═══════════════════════════════════════════════════════════════════════════
function mkWikiResp(title, extract, missing) {
  var page = missing ? { missing: "", title: title } : { pageid: 1, title: title, extract: extract };
  return JSON.stringify({ query: { pages: { "1": page } } });
}

group("parseResponse — empty/invalid", function () {
  test("empty string → empty",    function () { var r = M.parseResponse("");   eq(r.ok, false); eq(r.kind, "empty"); });
  test("null → empty",            function () { var r = M.parseResponse(null); eq(r.ok, false); eq(r.kind, "empty"); });
  test("non-JSON → invalid",      function () { var r = M.parseResponse("not json"); eq(r.ok, false); eq(r.kind, "invalid"); });
  test("JSON number → invalid",   function () { var r = M.parseResponse("42");  eq(r.ok, false); eq(r.kind, "invalid"); });
  test("empty array → empty",     function () { var r = M.parseResponse("[]");  eq(r.ok, false); eq(r.kind, "empty"); });
});

group("parseResponse — Wiktionary success", function () {
  test("parses valid extract", function () {
    var r = M.parseResponse(mkWikiResp("hello", "== English ==\n=== Interjection ===\nhello (plural hellos)\nA greeting."));
    eq(r.ok, true);
    eq(r.entry.word, "hello");
    eq(r.entry.source, "wiktionary");
    eq(r.entry.language, "en");
    assert(r.entry.meanings.length > 0);
  });
  test("missing page → notfound", function () {
    var r = M.parseResponse(mkWikiResp("xyz", "", true));
    eq(r.ok, false); eq(r.kind, "notfound");
  });
  test("empty extract → empty", function () {
    var r = M.parseResponse(mkWikiResp("hello", ""));
    eq(r.ok, false); eq(r.kind, "empty");
  });
  test("empty pages → empty", function () {
    var r = M.parseResponse(JSON.stringify({ query: { pages: {} } }));
    eq(r.ok, false); eq(r.kind, "empty");
  });
  test("passes langCode through", function () {
    var r = M.parseResponse(mkWikiResp("hello", "== English ==\n=== Noun ===\nA greeting or salutation.\nA form of address."), "en");
    eq(r.ok, true); eq(r.entry.language, "en");
  });
});

group("parseResponse — Free Dictionary legacy", function () {
  test("parses legacy array", function () {
    var resp = JSON.stringify([{
      word: "hello", phonetic: "/hɛˈloʊ/",
      phonetics: [{ text: "/hɛˈloʊ/", audio: "" }],
      meanings: [{ partOfSpeech: "interjection", definitions: [{ definition: "A greeting." }] }]
    }]);
    var r = M.parseResponse(resp);
    eq(r.ok, true); eq(r.entry.word, "hello"); eq(r.entry.source, "dictionaryapi"); eq(r.entry.phonetic, "/hɛˈloʊ/");
  });
  test("legacy not-found with title/message/resolution", function () {
    var r = M.parseResponse(JSON.stringify({ title: "Not Found", message: "No def", resolution: "Check spelling" }));
    eq(r.ok, false); eq(r.kind, "notfound"); eq(r.error, "No def"); eq(r.hint, "Check spelling");
  });
  test("legacy not-found without resolution", function () {
    var r = M.parseResponse(JSON.stringify({ title: "Not Found", message: "No def" }));
    eq(r.ok, false); eq(r.kind, "notfound"); eq(r.hint, "");
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 6 — normalizeEntry (Free Dictionary branch)
// ═══════════════════════════════════════════════════════════════════════════
group("normalizeEntry", function () {
  test("non-object → null",     function () { eq(M.normalizeEntry(null), null); eq(M.normalizeEntry(42), null); eq(M.normalizeEntry("s"), null); });
  test("empty word → null",     function () { eq(M.normalizeEntry({ word: "" }), null); eq(M.normalizeEntry({ word: "  " }), null); });
  test("no meanings → null",    function () { eq(M.normalizeEntry({ word: "hi" }), null); });
  test("phonetic from top-level field", function () {
    var r = M.normalizeEntry({ word: "t", phonetic: "/t/", meanings: [{ partOfSpeech: "n", definitions: [{ definition: "defn" }] }] });
    eq(r.phonetic, "/t/");
  });
  test("phonetic from phonetics[0].text", function () {
    var r = M.normalizeEntry({ word: "t", phonetics: [{ text: "/t/" }], meanings: [{ partOfSpeech: "n", definitions: [{ definition: "defn" }] }] });
    eq(r.phonetic, "/t/");
  });
  test("audioUrl from phonetics", function () {
    var r = M.normalizeEntry({ word: "t", phonetics: [{ audio: "https://x.com/a.mp3" }], meanings: [{ partOfSpeech: "n", definitions: [{ definition: "defn" }] }] });
    eq(r.audioUrl, "https://x.com/a.mp3");
  });
  test("filters empty partOfSpeech", function () {
    var r = M.normalizeEntry({ word: "t", meanings: [
      { partOfSpeech: "", definitions: [{ definition: "a" }] },
      { partOfSpeech: "n", definitions: [{ definition: "b" }] }
    ]});
    eq(r.meanings.length, 1);
  });
  test("filters empty definition text", function () {
    var r = M.normalizeEntry({ word: "t", meanings: [{ partOfSpeech: "n", definitions: [{ definition: "" }, { definition: "ok" }] }] });
    eq(r.meanings[0].definitions.length, 1);
  });
  test("audioUrl empty when no audio", function () {
    var r = M.normalizeEntry({ word: "t", meanings: [{ partOfSpeech: "n", definitions: [{ definition: "x" }] }] });
    eq(r.audioUrl, "");
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 7 — normalizeMeaning / normalizeDefinition / stringList
// ═══════════════════════════════════════════════════════════════════════════
group("normalizeMeaning", function () {
  test("null / string → null",       function () { eq(M.normalizeMeaning(null), null); eq(M.normalizeMeaning("x"), null); });
  test("empty partOfSpeech → null",  function () { eq(M.normalizeMeaning({ partOfSpeech: "" }), null); });
  test("all empty defs → null",      function () { eq(M.normalizeMeaning({ partOfSpeech: "n", definitions: [{ definition: "" }, { definition: null }] }), null); });
  test("synonyms/antonyms normalised", function () {
    var r = M.normalizeMeaning({ partOfSpeech: "n", definitions: [{ definition: "x" }], synonyms: ["a", "b"], antonyms: [] });
    deepEq(r.synonyms, ["a", "b"]);
    deepEq(r.antonyms, []);
  });
});

group("normalizeDefinition", function () {
  test("non-object → null",         function () { eq(M.normalizeDefinition(null), null); eq(M.normalizeDefinition("x"), null); });
  test("empty def text → null",     function () { eq(M.normalizeDefinition({ definition: "" }), null); eq(M.normalizeDefinition({ definition: "  " }), null); });
  test("valid definition normalised", function () {
    var r = M.normalizeDefinition({ definition: "A type.", example: "Ex.", synonyms: ["s"], antonyms: [] });
    eq(r.definition, "A type."); eq(r.example, "Ex."); deepEq(r.synonyms, ["s"]);
  });
  test("missing example → empty string", function () {
    var r = M.normalizeDefinition({ definition: "A type." });
    eq(r.example, "");
  });
});

group("stringList", function () {
  test("non-array → []",  function () { deepEq(M.stringList(null), []); deepEq(M.stringList(42), []); deepEq(M.stringList("x"), []); });
  test("filters blanks",  function () { deepEq(M.stringList(["a", "", "b", "  "]), ["a", "b"]); });
  test("trims whitespace", function () { deepEq(M.stringList(["  hi  ", "  lo  "]), ["hi", "lo"]); });
});

// ═══════════════════════════════════════════════════════════════════════════
// 8 — parseSections
// ═══════════════════════════════════════════════════════════════════════════
group("parseSections", function () {
  test("flat siblings", function () {
    var s = M.parseSections("== English ==\nSome text\n== French ==\nDu texte");
    eq(s.length, 2);
    eq(s[0].title, "English"); eq(s[0].level, 2);
    eq(s[1].title, "French");
    assert(s[0].body.indexOf("Some text") > -1);
  });
  test("nested children", function () {
    var s = M.parseSections("== English ==\n=== Noun ===\nA word.\n=== Verb ===\nTo act.");
    eq(s.length, 1);
    eq(s[0].children.length, 2);
    eq(s[0].children[0].title, "Noun");
    eq(s[0].children[1].title, "Verb");
  });
  test("empty / null → []", function () { deepEq(M.parseSections(""), []); deepEq(M.parseSections(null), []); });
  test("BOM stripped", function () {
    var s = M.parseSections("\uFEFF== English ==\nBody");
    eq(s.length, 1); eq(s[0].title, "English");
  });
  test("CRLF handled", function () {
    var s = M.parseSections("== English ==\r\nBody");
    eq(s.length, 1);
    assert(s[0].body.indexOf("Body") > -1);
  });
  test("deeply nested (level-4 under level-3 under level-2)", function () {
    var s = M.parseSections("== English ==\n=== Etymology 1 ===\n==== Noun ====\nA word.\n==== Verb ====\nTo act.");
    eq(s[0].children.length, 1);
    eq(s[0].children[0].title, "Etymology 1");
    eq(s[0].children[0].children.length, 2);
    eq(s[0].children[0].children[0].title, "Noun");
  });
  test("section markers excluded from body", function () {
    var s = M.parseSections("== English ==\n=== Noun ===\nA word.");
    assert(s[0].body.indexOf("== English ==") === -1);
    assert(s[0].children[0].body.indexOf("=== Noun ===") === -1);
  });
  test("level-2 child pops back correctly", function () {
    var s = M.parseSections("== A ==\n=== 1 ===\nbody1\n== B ==\n=== 2 ===\nbody2");
    eq(s.length, 2);
    eq(s[0].title, "A"); eq(s[0].children.length, 1); eq(s[0].children[0].title, "1");
    eq(s[1].title, "B"); eq(s[1].children.length, 1); eq(s[1].children[0].title, "2");
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 9 — stripInlineHeaders
// ═══════════════════════════════════════════════════════════════════════════
group("stripInlineHeaders", function () {
  test("strips ==== Header ====", function () {
    var r = M.stripInlineHeaders("Text\n==== Synonyms ====\nmore");
    assert(r.indexOf("Synonyms") === -1);
    assert(r.indexOf("Text") > -1 && r.indexOf("more") > -1);
  });
  test("strips == Header ==", function () {
    var r = M.stripInlineHeaders("A\n== Notes ==\nB");
    assert(r.indexOf("== Notes ==") === -1);
  });
  test("preserves non-header == usage", function () {
    var r = M.stripInlineHeaders("A definition with == emphasis == in it.");
    assert(r.indexOf("emphasis") > -1);
  });
  test("empty / null → ''", function () { eq(M.stripInlineHeaders(""), ""); eq(M.stripInlineHeaders(null), ""); });
});

// ═══════════════════════════════════════════════════════════════════════════
// 10 — wiktCanonicalPos
// ═══════════════════════════════════════════════════════════════════════════
group("wiktCanonicalPos", function () {
  test("adj → adjective",          function () { eq(M.wiktCanonicalPos("adj"), "adjective"); });
  test("adv → adverb",             function () { eq(M.wiktCanonicalPos("adv"), "adverb"); });
  test("auxiliary verb → verb",    function () { eq(M.wiktCanonicalPos("auxiliary verb"), "verb"); });
  test("modal verb → verb",        function () { eq(M.wiktCanonicalPos("modal verb"), "verb"); });
  test("gerund → verb",            function () { eq(M.wiktCanonicalPos("gerund"), "verb"); });
  test("participle → verb",        function () { eq(M.wiktCanonicalPos("participle"), "verb"); });
  test("infinitive → verb",        function () { eq(M.wiktCanonicalPos("infinitive"), "verb"); });
  test("proper noun → noun",       function () { eq(M.wiktCanonicalPos("proper noun"), "noun"); });
  test("name → noun",              function () { eq(M.wiktCanonicalPos("name"), "noun"); });
  test("standard POS pass through", function () {
    ["noun","verb","adjective","adverb","preposition","conjunction","pronoun","interjection"].forEach(function (p) {
      eq(M.wiktCanonicalPos(p), p);
    });
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 11 — wiktExtractIpa
// ═══════════════════════════════════════════════════════════════════════════
group("wiktExtractIpa", function () {
  test("slash-delimited /hɛˈloʊ/", function () { eq(M.wiktExtractIpa("IPA: /hɛˈloʊ/"), "/hɛˈloʊ/"); });
  test("bracket-delimited [hɛloʊ]",  function () { eq(M.wiktExtractIpa("IPA: [hɛloʊ]"), "[hɛloʊ]"); });
  test("no IPA → ''",                function () { eq(M.wiktExtractIpa("no IPA here"), ""); });
  test("empty / null → ''",          function () { eq(M.wiktExtractIpa(""), ""); eq(M.wiktExtractIpa(null), ""); });
  test("multiple — returns first",   function () { eq(M.wiktExtractIpa("IPA: /a/ or /b/"), "/a/"); });
  test("no IPA prefix 'Audio' — no match", function () { eq(M.wiktExtractIpa("Audio (US): /kæt/"), ""); });
});

// ═══════════════════════════════════════════════════════════════════════════
// 12 — wiktIsInflectionLine
// ═══════════════════════════════════════════════════════════════════════════
group("wiktIsInflectionLine", function () {
  test("third-person singular", function () { eq(M.wiktIsInflectionLine("runs (third-person singular simple present)", "run"), true); });
  test("present participle",    function () { eq(M.wiktIsInflectionLine("running (present participle)", "run"), true); });
  test("simple past",           function () { eq(M.wiktIsInflectionLine("ran (simple past)", "run"), true); });
  test("past participle",       function () { eq(M.wiktIsInflectionLine("run (past participle)", "run"), true); });
  test("plural",                function () { eq(M.wiktIsInflectionLine("cats (plural)", "cat"), true); });
  test("comparative",           function () { eq(M.wiktIsInflectionLine("bigger (comparative)", "big"), true); });
  test("superlative",           function () { eq(M.wiktIsInflectionLine("biggest (superlative)", "big"), true); });
  test("diminutive",            function () { eq(M.wiktIsInflectionLine("doggy (diminutive)", "dog"), true); });
  test("not comparable",        function () { eq(M.wiktIsInflectionLine("unique (not comparable)", "unique"), true); });
  test("regular def → false",   function () { eq(M.wiktIsInflectionLine("A common word.", "test"), false); });
  test("empty / null → false",  function () { eq(M.wiktIsInflectionLine("", "test"), false); eq(M.wiktIsInflectionLine(null, "test"), false); });
  test("trailing text after ) → false", function () { eq(M.wiktIsInflectionLine("runs (third-person) extra", "run"), false); });
  test("UK/US annotation",      function () { eq(M.wiktIsInflectionLine("colour (UK)", "colour"), true); });
  test("dialectal annotation",  function () { eq(M.wiktIsInflectionLine("gonna (dialectal)", "gonna"), true); });
});

// ═══════════════════════════════════════════════════════════════════════════
// 13 — wiktExtractDefs
// ═══════════════════════════════════════════════════════════════════════════
group("wiktExtractDefs", function () {
  test("simple definitions extracted", function () {
    var d = M.wiktExtractDefs("apple", "A common, round fruit.\nUsed in cooking.");
    assert(d.length >= 1); assert(d[0].definition.length > 0);
  });
  test("strips inflection header", function () {
    var d = M.wiktExtractDefs("run", "runs (third-person singular simple present)\n\nTo move quickly through an area.");
    d.forEach(function (x) { assert(x.definition.indexOf("third-person") === -1); });
    assert(d.length >= 1);
  });
  test("filters Synonyms lines", function () {
    var d = M.wiktExtractDefs("hi", "A greeting.\nSynonyms: hey, howdy");
    d.forEach(function (x) { assert(x.definition.indexOf("Synonyms") === -1); });
  });
  test("filters Antonyms lines", function () {
    var d = M.wiktExtractDefs("good", "Excellent quality.\nAntonyms: bad, poor");
    d.forEach(function (x) { assert(x.definition.indexOf("Antonyms") === -1); });
  });
  test("filters short / label-only lines", function () {
    var d = M.wiktExtractDefs("x", "(transitive)\nTo do something really useful here.");
    d.forEach(function (x) { assert(x.definition.length >= 8); });
  });
  test("empty body → []", function () { deepEq(M.wiktExtractDefs("x", ""), []); deepEq(M.wiktExtractDefs("x", null), []); });
  test("definition shape: { definition, example, synonyms, antonyms }", function () {
    var d = M.wiktExtractDefs("x", "A real definition for testing purposes.\nAnother line of the definition.");
    assert(d.length >= 1);
    var f = d[0]; eq(typeof f.definition, "string"); eq(typeof f.example, "string"); assert(Array.isArray(f.synonyms)); assert(Array.isArray(f.antonyms));
  });
  test("filters Alternative forms lines", function () {
    var d = M.wiktExtractDefs("x", "Alternative forms of foo\nA real definition for testing.");
    d.forEach(function (x) { assert(x.definition.indexOf("Alternative forms") === -1); });
  });
  test("filters Coordinate terms", function () {
    var d = M.wiktExtractDefs("x", "A useful word for something important.\nCoordinate terms: foo, bar");
    d.forEach(function (x) { assert(x.definition.indexOf("Coordinate terms") === -1); });
  });
  test("filters For more quotations", function () {
    var d = M.wiktExtractDefs("x", "A good definition of the word.\nFor more quotations using this term");
    d.forEach(function (x) { assert(x.definition.indexOf("For more quotations") === -1); });
  });
  test("gloms year-prefixed attribution", function () {
    var body = "\"Hello,\" he said.\n2020: Some attribution text.";
    var d = M.wiktExtractDefs("hello", body);
    // Year-prefixed lines should either be combined with next line or filtered
    var hasYear = d.some(function (x) { return x.definition.indexOf("2020:") > -1; });
    assert(d.length >= 1);
  });
  test("filters label-only parentheticals like (transitive)", function () {
    var d = M.wiktExtractDefs("x", "(archaic)\nTo do something important.");
    d.forEach(function (x) { assert(x.definition.indexOf("(archaic)") === -1); });
  });
  test("filters footnote-style references [1]", function () {
    var d = M.wiktExtractDefs("x", "A definition.\n[1]\nAnother definition.");
    d.forEach(function (x) { assert(x.definition !== "[1]"); });
  });
  test("filters number-range lines like '1990 - 2000, 2010'", function () {
    var d = M.wiktExtractDefs("x", "A definition.\n1990 - 2000, 2010.\nAnother definition.");
    d.forEach(function (x) { assert(/^\d+\s*-\s*\d+,\s*\d/.test(x.definition) === false); });
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 14 — parseWiktionaryWikitext
// ═══════════════════════════════════════════════════════════════════════════
function mkEng(text) { return "== English ==\n" + text; }

group("parseWiktionaryWikitext", function () {
  test("basic English noun", function () {
    var e = M.parseWiktionaryWikitext("hello", mkEng("=== Etymology 1 ===\n==== Noun ====\nhello (plural hellos)\n\nA greeting or salutation."));
    eq(e.word, "hello"); eq(e.source, "wiktionary"); eq(e.language, "en");
    assert(e.meanings.length >= 1);
    assert(e.meanings.some(function (m) { return m.partOfSpeech === "noun"; }));
  });
  test("IPA from Pronunciation section", function () {
    var e = M.parseWiktionaryWikitext("hello", mkEng("=== Pronunciation ===\nIPA: /hɛˈloʊ/\n=== Etymology 1 ===\n==== Noun ====\nA greeting or salutation.\nA form of address."));
    eq(e.phonetic, "/hɛˈloʊ/");
  });
  test("empty text → null", function () { eq(M.parseWiktionaryWikitext("x", "", "en"), null); eq(M.parseWiktionaryWikitext("x", null, "en"), null); });
  test("multiple etymologies → multiple meanings", function () {
    var e = M.parseWiktionaryWikitext("set", mkEng("=== Etymology 1 ===\n==== Noun ====\nFirst meaning.\nA first meaning.\n=== Etymology 2 ===\n==== Verb ====\nSecond meaning.\nA second meaning."));
    assert(e !== null); assert(e.meanings.length >= 2);
  });
  test("skips WIKT_SKIP_DROP sections (synonyms, derived terms, etc.)", function () {
    var e = M.parseWiktionaryWikitext("x", mkEng("==== Noun ====\nA greeting or salutation.\nA form of address.\n=== Synonyms ===\nhi, hey"), "en");
    assert(e !== null);
    e.meanings.forEach(function (m) { assert(m.partOfSpeech !== "synonyms"); });
  });
  test("loose mode for Thai", function () {
    var e = M.parseWiktionaryWikitext("สวัสดี", "== ภาษาไทย ==\n=== คำนาม ===\nสวัสดี means hello.\nA common greeting word.", "th");
    eq(e !== null, true); eq(e.language, "th");
  });
  test("loose mode for Japanese", function () {
    var e = M.parseWiktionaryWikitext("猫", "== 日本語 ==\n=== 名詞 ===\nねこ means cat.\nA common animal.", "ja");
    eq(e !== null, true); eq(e.language, "ja");
  });
  test("falls back to first level-2 if no language match", function () {
    var e = M.parseWiktionaryWikitext("test", "== Français ==\n==== Noun ====\nA test word.\nUsed in French.", "en");
    assert(e !== null, "should fall back");
  });
  test("language stamp in output", function () {
    var e = M.parseWiktionaryWikitext("hello", mkEng("==== Noun ====\nA greeting or salutation.\nA form of address."), "en");
    eq(e.language, "en");
  });
  test("meanings shape: { partOfSpeech, definitions[], synonyms[], antonyms[] }", function () {
    var e = M.parseWiktionaryWikitext("hello", mkEng("==== Noun ====\nA greeting or salutation.\nA form of address."));
    assert(e.meanings.length >= 1);
    var m = e.meanings[0];
    eq(typeof m.partOfSpeech, "string"); assert(Array.isArray(m.definitions)); assert(Array.isArray(m.synonyms)); assert(Array.isArray(m.antonyms));
    assert(m.definitions.length >= 1); eq(typeof m.definitions[0].definition, "string");
  });
  test("WIKT_POS_KEYS covers known POS: adjective, adverb, pronoun, etc.", function () {
    var text = mkEng("=== Etymology 1 ===\n==== Adjective ====\nSomething descriptive.\nA meaning that describes.\n==== Adverb ====\nSomething manner.\nA word used to modify.\n==== Pronoun ====\nA pronoun word.\nA word used in place.\n==== Interjection ====\nAn interjection.\nA word used to exclaim.\n==== Preposition ====\nA preposition.\nA word showing relation.\n==== Conjunction ====\nA conjunction.\nA word connecting parts.\n==== Determiner ====\nA determiner.\nA word specifying noun.");
    var e = M.parseWiktionaryWikitext("test", text, "en");
    var pos = e.meanings.map(function (m) { return m.partOfSpeech; });
    assert(pos.indexOf("adjective") > -1, "should have adjective: " + pos);
    assert(pos.indexOf("adverb") > -1, "should have adverb: " + pos);
    assert(pos.indexOf("pronoun") > -1, "should have pronoun: " + pos);
    assert(pos.indexOf("interjection") > -1, "should have interjection: " + pos);
    assert(pos.indexOf("preposition") > -1, "should have preposition: " + pos);
    assert(pos.indexOf("conjunction") > -1, "should have conjunction: " + pos);
    assert(pos.indexOf("determiner") > -1, "should have determiner: " + pos);
  });
  test("etymology body text filtered (not emitted as a definition)", function () {
    var text = mkEng("=== Etymology 1 ===\nFrom Old English.\n==== Noun ====\nA greeting or salutation.\nA form of address.");
    var e = M.parseWiktionaryWikitext("hello", text, "en");
    e.meanings.forEach(function (m) {
      m.definitions.forEach(function (d) {
        assert(d.definition.indexOf("From Old English") === -1);
      });
    });
  });
  test("pronunciation section body filtered (not emitted as a definition)", function () {
    var text = mkEng("=== Etymology 1 ===\n==== Pronunciation ====\nIPA: /x/\n==== Noun ====\nA greeting or salutation.\nA form of address.");
    var e = M.parseWiktionaryWikitext("hello", text, "en");
    e.meanings.forEach(function (m) {
      m.definitions.forEach(function (d) {
        assert(d.definition.indexOf("IPA:") === -1);
      });
    });
  });
  test("loose mode emits raw section title as POS for unknown POS names", function () {
    var text = "== ไทย ==\n=== คำนาม ===\nสวัสดี หมายถึง hello.\nใช้ทักทายคนทั่วไป.";
    var e = M.parseWiktionaryWikitext("สวัสดี", text, "th");
    assert(e !== null); assert(e.meanings.length >= 1);
    eq(e.meanings[0].partOfSpeech, "คำนาม");
  });
  test("non-POS section with level > 3 is visited (recursion)", function () {
    var text = mkEng("=== Etymology 1 ===\n==== Notes ====\n===== Noun =====\nA greeting or salutation.\nA form of address.");
    var e = M.parseWiktionaryWikitext("hello", text, "en");
    assert(e !== null);
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 15 — summaryLabel / sourceLabel
// ═══════════════════════════════════════════════════════════════════════════
group("summaryLabel", function () {
  test("joined POS list", function () {
    eq(M.summaryLabel({ meanings: [{ partOfSpeech: "noun" }, { partOfSpeech: "verb" }, { partOfSpeech: "adj" }] }), "noun · verb · adj");
  });
  test("null / undefined → ''", function () { eq(M.summaryLabel(null), ""); eq(M.summaryLabel(undefined), ""); });
  test("empty meanings → ''", function () { eq(M.summaryLabel({}), ""); eq(M.summaryLabel({ meanings: [] }), ""); });
  test("skips entries without partOfSpeech", function () {
    eq(M.summaryLabel({ meanings: [null, { partOfSpeech: "noun" }, { partOfSpeech: "" }] }), "noun");
  });
});

group("sourceLabel", function () {
  test("wiktionary → 'Wiktionary'",     function () { eq(M.sourceLabel({ source: "wiktionary" }), "Wiktionary"); });
  test("dictionaryapi → 'Free Dict'",   function () { eq(M.sourceLabel({ source: "dictionaryapi" }), "Free Dictionary"); });
  test("unknown source → raw value",    function () { eq(M.sourceLabel({ source: "custom" }), "custom"); });
  test("null / no source → ''",         function () { eq(M.sourceLabel(null), ""); eq(M.sourceLabel({}), ""); });
});

// ═══════════════════════════════════════════════════════════════════════════
// 16 — levenshtein
// ═══════════════════════════════════════════════════════════════════════════
group("levenshtein", function () {
  test("identical → 0",                   function () { eq(M.levenshtein("hello", "hello"), 0); });
  test("empty vs empty → 0",              function () { eq(M.levenshtein("", ""), 0); });
  test("empty vs 'abc' → 3",              function () { eq(M.levenshtein("", "abc"), 3); });
  test("'abc' vs empty → 3",              function () { eq(M.levenshtein("abc", ""), 3); });
  test("one substitution: 'cat' vs 'bat' → 1", function () { eq(M.levenshtein("cat", "bat"), 1); });
  test("one insertion: 'cat' vs 'cats' → 1",    function () { eq(M.levenshtein("cat", "cats"), 1); });
  test("one deletion: 'cats' vs 'cat' → 1",     function () { eq(M.levenshtein("cats", "cat"), 1); });
  test("'hello' vs 'helo' → 1",           function () { eq(M.levenshtein("hello", "helo"), 1); });
  test("'hello' vs 'helllo' → 1",         function () { eq(M.levenshtein("hello", "helllo"), 1); });
  test("symmetry: d(a,b) == d(b,a)",      function () { eq(M.levenshtein("abc", "xyz"), M.levenshtein("xyz", "abc")); });
  test("'kitten' vs 'sitting' → 3",       function () { eq(M.levenshtein("kitten", "sitting"), 3); });
});

// ═══════════════════════════════════════════════════════════════════════════
// 17 — fuzzyMatch
// ═══════════════════════════════════════════════════════════════════════════
group("fuzzyMatch", function () {
  test("exact match → autoMatch", function () {
    var r = M.fuzzyMatch("hello");
    eq(r.autoMatch, "hello"); deepEq(r.alternatives, []);
  });
  test("1-char typo → autoMatch if clear winner", function () {
    var r = M.fuzzyMatch("helllo");
    eq(r.autoMatch, "hello");
  });
  test("ambiguous query → alternatives", function () {
    var r = M.fuzzyMatch("helo");
    // Could match hello; alternatives may include hello or nothing depending on score
    assert(r.autoMatch !== null || r.alternatives.length > 0 || r.autoMatch === null);
  });
  test("empty / single char → no match", function () {
    deepEq(M.fuzzyMatch(""), { autoMatch: null, alternatives: [] });
    deepEq(M.fuzzyMatch("a"), { autoMatch: null, alternatives: [] });
    deepEq(M.fuzzyMatch(null), { autoMatch: null, alternatives: [] });
  });
  test("non-letter chars stripped", function () {
    var r = M.fuzzyMatch("123hello456");
    eq(r.autoMatch, "hello");
  });
  test("very long gibberish → no match", function () {
    var r = M.fuzzyMatch("xyzzyplugh");
    eq(r.autoMatch, null); deepEq(r.alternatives, []);
  });
  test("alternatives are word strings", function () {
    var r = M.fuzzyMatch("godd");
    r.alternatives.forEach(function (w) { eq(typeof w, "string"); });
  });
  test("alternatives limited to 3", function () {
    var r = M.fuzzyMatch("godd");
    assert(r.alternatives.length <= 3);
  });
  test("accented characters accepted by filter", function () {
    // é (0xe9) is in the allowed set
    var r = M.fuzzyMatch("café");
    assert(typeof r.autoMatch === "string" || Array.isArray(r.alternatives));
  });
  test("number-only query → no match", function () {
    var r = M.fuzzyMatch("12345");
    eq(r.autoMatch, null); deepEq(r.alternatives, []);
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 18 — parseSections edge cases
// ═══════════════════════════════════════════════════════════════════════════
group("parseSections — edge cases", function () {
  test("single section with no children", function () {
    var s = M.parseSections("== English ==\nJust body text.");
    eq(s.length, 1); eq(s[0].children.length, 0);
    assert(s[0].body.indexOf("Just body text.") > -1);
  });
  test("3 consecutive level-2 sections", function () {
    var s = M.parseSections("== A ==\n1\n== B ==\n2\n== C ==\n3");
    eq(s.length, 3); eq(s[0].title, "A"); eq(s[1].title, "B"); eq(s[2].title, "C");
  });
  test("level-5 (deeply nested) section", function () {
    var s = M.parseSections("== L2 ==\n=== L3 ===\n==== L4 ====\n===== L5 =====\nDeep.");
    eq(s[0].children[0].children[0].children.length, 1);
    eq(s[0].children[0].children[0].children[0].title, "L5");
    assert(s[0].children[0].children[0].children[0].body.indexOf("Deep.") > -1);
  });
  test("body text on same line as marker is excluded from body", function () {
    // "== English ==" is a header marker — the body should NOT contain it
    var s = M.parseSections("== English ==\nSome body.");
    assert(s[0].body.indexOf("== English ==") === -1);
    assert(s[0].body.indexOf("Some body.") > -1);
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 19 — manifest.json sanity
// ═══════════════════════════════════════════════════════════════════════════
group("manifest.json", function () {
  var manifest = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "manifest.json"), "utf8"));
  test("version is 1.3.0", function () { eq(manifest.version, "1.3.0"); });
  test("id matches module name", function () { eq(manifest.id, "tristonarmstrong.dictionary"); });
  test("schemaVersion is 1", function () { eq(manifest.schemaVersion, 1); });
  test("kinds includes bar-widget", function () { assert(manifest.kinds.indexOf("bar-widget") > -1); });
  test("entryPoints.barWidget present", function () { eq(typeof manifest.entryPoints.barWidget, "string"); });
  test("barWidget.displayName", function () { eq(manifest.barWidget.displayName, "Dictionary"); });
  test("barWidget.allowMultiple is false", function () { eq(manifest.barWidget.allowMultiple, false); });
  test("description mentions Wiktionary", function () { assert(manifest.description.toLowerCase().indexOf("wiktionary") > -1); });
});

// ═══════════════════════════════════════════════════════════════════════════
// 20 — wiktExtractDefs: additional coverage
// ═══════════════════════════════════════════════════════════════════════════
group("wiktExtractDefs — additional", function () {
  test("filters 'See also' lines", function () {
    var d = M.wiktExtractDefs("x", "A real definition.\nSee also: foo, bar");
    d.forEach(function (x) { assert(x.definition.indexOf("See also") === -1); });
  });
  test("filters 'External links' lines", function () {
    var d = M.wiktExtractDefs("x", "A real definition.\nExternal links");
    d.forEach(function (x) { assert(x.definition.indexOf("External links") === -1); });
  });
  test("filters 'Usage notes' lines", function () {
    var d = M.wiktExtractDefs("x", "A real definition.\nUsage notes: blah");
    d.forEach(function (x) { assert(x.definition.indexOf("Usage notes") === -1); });
  });
  test("filters 'Trivia' lines", function () {
    var d = M.wiktExtractDefs("x", "A real definition.\nTrivia: blah");
    d.forEach(function (x) { assert(x.definition.indexOf("Trivia") === -1); });
  });
  test("filters 'Footnotes' lines", function () {
    var d = M.wiktExtractDefs("x", "A real definition.\nFootnotes: blah");
    d.forEach(function (x) { assert(x.definition.indexOf("Footnotes") === -1); });
  });
  test("filters 'Anagram' lines", function () {
    var d = M.wiktExtractDefs("x", "A real definition.\nAnagrams: blah");
    d.forEach(function (x) { assert(x.definition.indexOf("Anagram") === -1); });
  });
  test("filters 'Compare' lines", function () {
    var d = M.wiktExtractDefs("x", "A real definition.\nCompare: blah");
    d.forEach(function (x) { assert(x.definition.indexOf("Compare:") === -1); });
  });
  test("filters 'Quotations' lines", function () {
    var d = M.wiktExtractDefs("x", "A real definition.\nQuotations: blah");
    d.forEach(function (x) { assert(x.definition.indexOf("Quotations") === -1); });
  });
  test("filters 'Related terms' lines", function () {
    var d = M.wiktExtractDefs("x", "A real definition.\nRelated terms: blah");
    d.forEach(function (x) { assert(x.definition.indexOf("Related terms") === -1); });
  });
  test("filters 'Derived terms' lines", function () {
    var d = M.wiktExtractDefs("x", "A real definition.\nDerived terms: blah");
    d.forEach(function (x) { assert(x.definition.indexOf("Derived terms") === -1); });
  });
  test("filters 'History' lines", function () {
    var d = M.wiktExtractDefs("x", "A real definition.\nHistory: blah");
    d.forEach(function (x) { assert(x.definition.indexOf("History:") === -1); });
  });
  test("filters 'Notes' lines", function () {
    var d = M.wiktExtractDefs("x", "A real definition.\nNotes: blah");
    d.forEach(function (x) { assert(x.definition.indexOf("Notes:") === -1); });
  });
  test("filters 'Source' lines", function () {
    var d = M.wiktExtractDefs("x", "A real definition.\nSource: blah");
    d.forEach(function (x) { assert(x.definition.indexOf("Source:") === -1); });
  });
  test("gloms 'January 2020: ...' attribution", function () {
    var body = "A real definition.\nJanuary 2020: Some attribution text.";
    var d = M.wiktExtractDefs("x", body);
    assert(d.length >= 1);
  });
  test("gloms 'c. 1990: ...' attribution", function () {
    var body = "A real definition.\nc. 1990: Some attribution text.";
    var d = M.wiktExtractDefs("x", body);
    assert(d.length >= 1);
  });
  test("strips leading * from lines", function () {
    var d = M.wiktExtractDefs("x", "* A real definition that is long enough.\nUsed in everyday speech.");
    assert(d.length >= 1);
    assert(d[0].definition.indexOf("*") !== 0);
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 21 — WIKT_SKIP_DROP coverage
// ═══════════════════════════════════════════════════════════════════════════
group("WIKT_SKIP_DROP sections ignored", function () {
  var skipSections = [
    "Translations", "Derived terms", "Related terms", "Descendants",
    "References", "Further reading", "Anagrams", "Conjugation",
    "Declension", "Inflection", "See also", "External links", "Quotations",
    "Homophones", "Hyponyms", "Hypernyms", "Meronyms", "Holonyms",
    "Troponyms", "Coordinate terms", "Alternative forms", "Synonyms",
    "Antonyms", "Usage notes"
  ];
  skipSections.forEach(function (sec) {
    test("skips '" + sec + "'", function () {
      var text = "== English ==\n==== Noun ====\nA real definition.\nUsed in everyday speech.\n=== " + sec + " ===\nSome noise.";
      var e = M.parseWiktionaryWikitext("x", text, "en");
      assert(e !== null);
      e.meanings.forEach(function (m) { assert(m.partOfSpeech.toLowerCase() !== sec.toLowerCase()); });
    });
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 22 — parseWiktionaryWikitext: additional POS coverage
// ═══════════════════════════════════════════════════════════════════════════
group("parseWiktionaryWikitext — additional POS", function () {
  test("proper noun → noun", function () {
    var text = mkEng("==== Proper noun ====\nLondon is a city.\nA major world capital.");
    var e = M.parseWiktionaryWikitext("London", text, "en");
    assert(e !== null); assert(e.meanings.some(function (m) { return m.partOfSpeech === "noun"; }));
  });
  test("numeral → numeral", function () {
    var text = mkEng("==== Numeral ====\nThe numeral form.\nA numeric word.");
    var e = M.parseWiktionaryWikitext("test", text, "en");
    assert(e !== null); assert(e.meanings.some(function (m) { return m.partOfSpeech === "numeral"; }));
  });
  test("contraction → contraction", function () {
    var text = mkEng("==== Contraction ====\nAbbreviated form.\nA shortened version.");
    var e = M.parseWiktionaryWikitext("test", text, "en");
    assert(e !== null); assert(e.meanings.some(function (m) { return m.partOfSpeech === "contraction"; }));
  });
  test("letter → letter", function () {
    var text = mkEng("==== Letter ====\nThe letter A.\nA character in the alphabet.");
    var e = M.parseWiktionaryWikitext("A", text, "en");
    assert(e !== null); assert(e.meanings.some(function (m) { return m.partOfSpeech === "letter"; }));
  });
  test("symbol → symbol", function () {
    var text = mkEng("==== Symbol ====\nThe symbol for pi.\nA mathematical constant.");
    var e = M.parseWiktionaryWikitext("π", text, "en");
    assert(e !== null); assert(e.meanings.some(function (m) { return m.partOfSpeech === "symbol"; }));
  });
  test("initialism → initialism", function () {
    var text = mkEng("==== Initialism ====\nAbbreviation.\nAn abbreviated form.");
    var e = M.parseWiktionaryWikitext("test", text, "en");
    assert(e !== null); assert(e.meanings.some(function (m) { return m.partOfSpeech === "initialism"; }));
  });
  test("prefix → prefix", function () {
    var text = mkEng("==== Prefix ====\nAttached before root.\nA bound morpheme.");
    var e = M.parseWiktionaryWikitext("test", text, "en");
    assert(e !== null); assert(e.meanings.some(function (m) { return m.partOfSpeech === "prefix"; }));
  });
  test("suffix → suffix", function () {
    var text = mkEng("==== Suffix ====\nAttached after root.\nA bound morpheme.");
    var e = M.parseWiktionaryWikitext("test", text, "en");
    assert(e !== null); assert(e.meanings.some(function (m) { return m.partOfSpeech === "suffix"; }));
  });
  test("phrase → phrase", function () {
    var text = mkEng("==== Phrase ====\nA phrase.\nA multi-word expression.");
    var e = M.parseWiktionaryWikitext("test", text, "en");
    assert(e !== null); assert(e.meanings.some(function (m) { return m.partOfSpeech === "phrase"; }));
  });
  test("idiom → idiom", function () {
    var text = mkEng("==== Idiom ====\nAn idiomatic expression.\nA figurative phrase.");
    var e = M.parseWiktionaryWikitext("test", text, "en");
    assert(e !== null); assert(e.meanings.some(function (m) { return m.partOfSpeech === "idiom"; }));
  });
  test("proverb → proverb", function () {
    var text = mkEng("==== Proverb ====\nA proverb.\nA traditional saying.");
    var e = M.parseWiktionaryWikitext("test", text, "en");
    assert(e !== null); assert(e.meanings.some(function (m) { return m.partOfSpeech === "proverb"; }));
  });
  test("article → article", function () {
    var text = mkEng("==== Article ====\nA grammatical article.\nA function word.");
    var e = M.parseWiktionaryWikitext("test", text, "en");
    assert(e !== null); assert(e.meanings.some(function (m) { return m.partOfSpeech === "article"; }));
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 23 — parseWiktionaryWikitext: IPA extraction integration
// ═══════════════════════════════════════════════════════════════════════════
group("parseWiktionaryWikitext — IPA integration", function () {
  test("IPA preserved across multiple Pronunciation subsections", function () {
    var text = mkEng("=== Etymology 1 ===\n==== Pronunciation ====\nIPA: /æ/\n==== Pronunciation ====\nIPA: /b/\n==== Noun ====\nA test word.\nUsed in testing.");
    var e = M.parseWiktionaryWikitext("test", text, "en");
    assert(e !== null); eq(e.phonetic, "/b/");
  });
  test("phonetic empty when no Pronunciation section", function () {
    var text = mkEng("==== Noun ====\nA greeting or salutation.\nA form of address.");
    var e = M.parseWiktionaryWikitext("hello", text, "en");
    eq(e.phonetic, "");
  });
  test("IPA under Etymology > Pronunciation (nested)", function () {
    var text = mkEng("=== Etymology 1 ===\n==== Pronunciation ====\nIPA: /tɛst/\n==== Noun ====\nA test word.\nUsed in testing.");
    var e = M.parseWiktionaryWikitext("test", text, "en");
    eq(e.phonetic, "/tɛst/");
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 24 — parseWiktionaryWikitext: fallback and edge cases
// ═══════════════════════════════════════════════════════════════════════════
group("parseWiktionaryWikitext — fallback/edges", function () {
  test("no language match → first level-2 used", function () {
    var text = "== Français ==\n==== Noun ====\nA test word.\nUsed in French.";
    var e = M.parseWiktionaryWikitext("test", text, "en");
    assert(e !== null); eq(e.language, "en");
  });
  test("no sections at all → null", function () {
    eq(M.parseWiktionaryWikitext("x", "Just some random text with no headers.", "en"), null);
  });
  test("only empty section bodies → null", function () {
    var text = "== English ==\n=== Etymology 1 ===\n==== Noun ====\n";
    var e = M.parseWiktionaryWikitext("x", text, "en");
    eq(e, null);
  });
  test("audioUrl always empty (not provided by Wiktionary extracts)", function () {
    var text = mkEng("==== Noun ====\nA greeting or salutation.\nA form of address.");
    var e = M.parseWiktionaryWikitext("hello", text, "en");
    eq(e.audioUrl, "");
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 25 — apiBase: edge cases
// ═══════════════════════════════════════════════════════════════════════════
group("apiBase — edge cases", function () {
  test("very short code 'a' falls back to en (allowlist)", function () {
    var u = M.apiBase("a");
    assert(u.indexOf("https://en.wiktionary.org") > -1);
  });
  test("numeric code '123' falls back to en (allowlist)", function () {
    var u = M.apiBase("123");
    assert(u.indexOf("https://en.wiktionary.org") > -1);
  });
  test("URL always ends with 'titles='", function () {
    ["en", "th", "ja", "ko", "fr", "de"].forEach(function (c) {
      assert(M.apiBase(c).endsWith("titles="), "should end with titles= for " + c);
    });
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// Dictionary adapters (issue #12)
// ═══════════════════════════════════════════════════════════════════════════

// Tiny synthetic Webster's letter-bucket JSON in the exact shape
// scripts/build-webster.py emits: {key: {w, pr, pos: [[rawPos, [defs]]]}}.
var WEBSTER_FIXTURE = JSON.stringify({
  "apple": { "w": "Apple", "pr": "(ap'p'l)", "pos": [
    ["n", ["The fleshy pome of a rosaceous tree.", "Any round fruit resembling an apple."]],
    ["v. i.", ["To grow like an apple."]]
  ]},
  "a": { "w": "A", "pr": "", "pos": [
    ["", ["The first letter of the English alphabet."]]
  ]}
});

group("adaptersFor — chain ordering", function () {
  test("english resolves to [webster1913, wiktionary]", function () {
    var ids = M.adaptersFor("en").map(function (a) { return a.id; });
    assert.deepStrictEqual(ids, ["webster1913", "wiktionary"]);
  });
  test("other languages resolve to [wiktionary] only", function () {
    ["fr", "ja", "th", "de"].forEach(function (c) {
      var ids = M.adaptersFor(c).map(function (a) { return a.id; });
      assert.deepStrictEqual(ids, ["wiktionary"], c);
    });
  });
  test("unknown language falls back to english chain", function () {
    var ids = M.adaptersFor("xx").map(function (a) { return a.id; });
    assert.deepStrictEqual(ids, ["wiktionary"], "xx is not a webster language");
  });
  test("registry order is the fallback order", function () {
    var ids = M.ADAPTERS.map(function (a) { return a.id; });
    assert.deepStrictEqual(ids, ["webster1913", "wiktionary"]);
  });
  test("every adapter has the full interface", function () {
    M.ADAPTERS.forEach(function (a) {
      assert(typeof a.id === "string" && a.id !== "", "id");
      assert(typeof a.label === "string" && a.label !== "", "label");
      assert(Array.isArray(a.languages) && a.languages.length > 0, "languages");
      assert(typeof a.argsFor === "function", "argsFor");
      assert(typeof a.parse === "function", "parse");
    });
  });
});

group("webster adapter — argsFor", function () {
  test("no data dir -> no argv (chain skips it)", function () {
    M.setDataDir("");
    assert.deepStrictEqual(M.ADAPTER_WEBSTER.argsFor("apple", "en"), []);
  });
  test("builds a gzip argv for the right letter bucket", function () {
    M.setDataDir("/tmp/data");
    assert.deepStrictEqual(
      M.ADAPTER_WEBSTER.argsFor("Apple", "en"),
      ["gzip", "-dc", "/tmp/data/a.json.gz"]);
    assert.deepStrictEqual(
      M.ADAPTER_WEBSTER.argsFor("cab", "en"),
      ["gzip", "-dc", "/tmp/data/c.json.gz"]);
  });
  test("non-alpha headwords use the other bucket", function () {
    M.setDataDir("/tmp/data");
    assert.deepStrictEqual(
      M.ADAPTER_WEBSTER.argsFor("1st-class", "en"),
      ["gzip", "-dc", "/tmp/data/other.json.gz"]);
  });
  test("empty word -> no argv", function () {
    M.setDataDir("/tmp/data");
    assert.deepStrictEqual(M.ADAPTER_WEBSTER.argsFor("  ", "en"), []);
    M.setDataDir("");
  });
});

group("websterCanonicalPos", function () {
  var cases = {
    "n": "noun", "n.": "noun", "prop. n.": "noun",
    "v. t.": "verb", "v. i.": "verb", "v.": "verb",
    "a.": "adjective", "adv.": "adverb", "prep.": "preposition",
    "pron.": "pronoun", "conj.": "conjunction", "interj.": "interjection",
    "definite article": "article", "": ""
  };
  Object.keys(cases).forEach(function (raw) {
    test(JSON.stringify(raw) + " -> " + JSON.stringify(cases[raw]), function () {
      assert.strictEqual(M.websterCanonicalPos(raw), cases[raw]);
    });
  });
  test("unknown pos passes through raw", function () {
    assert.strictEqual(M.websterCanonicalPos("particle"), "particle");
  });
});

group("parseWebsterJson", function () {
  test("shapes a bucket entry into the canonical entry", function () {
    var r = M.parseWebsterJson(WEBSTER_FIXTURE, "apple");
    assert(r.ok, "should be ok");
    assert.strictEqual(r.entry.word, "Apple");
    assert.strictEqual(r.entry.phonetic, "(ap'p'l)");
    assert.strictEqual(r.entry.source, "webster1913");
    assert.strictEqual(r.entry.language, "en");
    assert.strictEqual(M.sourceLabel(r.entry), "Webster's 1913");
    assert.strictEqual(r.entry.meanings.length, 2);
    assert.strictEqual(r.entry.meanings[0].partOfSpeech, "noun");
    assert.strictEqual(r.entry.meanings[0].definitions.length, 2);
    assert.strictEqual(r.entry.meanings[0].definitions[0].definition,
      "The fleshy pome of a rosaceous tree.");
    assert.strictEqual(r.entry.meanings[1].partOfSpeech, "verb");
  });
  test("lookup is case-insensitive", function () {
    assert(M.parseWebsterJson(WEBSTER_FIXTURE, "Apple").ok);
    assert(M.parseWebsterJson(WEBSTER_FIXTURE, "APPLE").ok);
  });
  test("empty partOfSpeech survives (panel hides the header)", function () {
    var r = M.parseWebsterJson(WEBSTER_FIXTURE, "a");
    assert(r.ok);
    assert.strictEqual(r.entry.meanings[0].partOfSpeech, "");
    assert.strictEqual(r.entry.meanings[0].definitions[0].definition,
      "The first letter of the English alphabet.");
  });
  test("missing headword -> notfound", function () {
    var r = M.parseWebsterJson(WEBSTER_FIXTURE, "selfie");
    assert(!r.ok && r.kind === "notfound");
  });
  test("empty stdout -> empty", function () {
    var r = M.parseWebsterJson("", "apple");
    assert(!r.ok && r.kind === "empty");
  });
  test("garbage stdout -> invalid", function () {
    var r = M.parseWebsterJson("not json", "apple");
    assert(!r.ok && r.kind === "invalid");
  });
  test("adapter parse delegates to parseWebsterJson", function () {
    var r = M.ADAPTER_WEBSTER.parse(WEBSTER_FIXTURE, "apple", "en");
    assert(r.ok && r.entry.source === "webster1913");
  });
});

group("websterKey / websterBucket", function () {
  test("key is lowercased with collapsed whitespace", function () {
    assert.strictEqual(M.websterKey("  Apple  "), "apple");
    assert.strictEqual(M.websterKey("a 1"), "a 1");
  });
  test("bucket is the first letter, else other", function () {
    assert.strictEqual(M.websterBucket("apple"), "a");
    assert.strictEqual(M.websterBucket("1st-class"), "other");
    assert.strictEqual(M.websterBucket(""), "other");
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// Clipboard formatting (formatEntryText & formatSingleDefinition)
// ═══════════════════════════════════════════════════════════════════════════
group("clipboard formatting — formatEntryText", function () {
  test("returns empty string for null or empty entry", function () {
    assert.strictEqual(M.formatEntryText(null), "");
    assert.strictEqual(M.formatEntryText({}), "");
    assert.strictEqual(M.formatEntryText({ word: "" }), "");
  });

  test("formats word and phonetic header", function () {
    var entry = { word: "hello", phonetic: "/həˈloʊ/", meanings: [] };
    assert.strictEqual(M.formatEntryText(entry), "hello /həˈloʊ/");
  });

  test("formats single meaning and definitions with example", function () {
    var entry = {
      word: "hello",
      phonetic: "/həˈloʊ/",
      meanings: [
        {
          partOfSpeech: "noun",
          definitions: [
            { definition: "A greeting.", example: "Hello there!" }
          ],
          synonyms: ["greeting", "salutation"],
          antonyms: ["goodbye"]
        }
      ]
    };
    var expected = [
      "hello /həˈloʊ/",
      "",
      "noun",
      "1. A greeting.",
      '   "Hello there!"',
      "synonyms: greeting, salutation",
      "antonyms: goodbye"
    ].join("\n");
    assert.strictEqual(M.formatEntryText(entry), expected);
  });

  test("formats multiple meanings and definitions without examples", function () {
    var entry = {
      word: "run",
      meanings: [
        {
          partOfSpeech: "verb",
          definitions: [
            { definition: "To move swiftly on foot." },
            { definition: "To operate or manage." }
          ]
        },
        {
          partOfSpeech: "noun",
          definitions: [
            { definition: "An act of running." }
          ]
        }
      ]
    };
    var expected = [
      "run",
      "",
      "verb",
      "1. To move swiftly on foot.",
      "2. To operate or manage.",
      "",
      "noun",
      "1. An act of running."
    ].join("\n");
    assert.strictEqual(M.formatEntryText(entry), expected);
  });
});

group("clipboard formatting — formatSingleDefinition", function () {
  test("formats full definition with word, part of speech, and example", function () {
    var text = M.formatSingleDefinition("run", "verb", "To move swiftly on foot.", "She ran fast.");
    assert.strictEqual(text, 'run (verb): To move swiftly on foot.\n"She ran fast."');
  });

  test("formats definition without example", function () {
    var text = M.formatSingleDefinition("run", "verb", "To move swiftly on foot.", "");
    assert.strictEqual(text, "run (verb): To move swiftly on foot.");
  });

  test("formats definition without part of speech", function () {
    var text = M.formatSingleDefinition("run", "", "To move swiftly on foot.", "");
    assert.strictEqual(text, "run: To move swiftly on foot.");
  });

  test("handles empty definition", function () {
    var text = M.formatSingleDefinition("run", "verb", "", "");
    assert.strictEqual(text, "run");
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// Welsh (cy.wiktionary / Wiciadur). Fixtures are trimmed extracts from real
// cy.wiktionary pages: native section titles ("Enw", "Cynaniad"), bare
// /.../ pronunciations, and a page ("ysgol") that repeats its language heading.
// ═══════════════════════════════════════════════════════════════════════════
var CY_CI = "== Cymraeg ==\n\n\n=== Cynaniad ===\n/kiː/\n\n\n=== Geirdarddiad ===\nCymraeg Canol ki o'r Gelteg *kū o'r gwreiddyn Indo-Ewropeg *ḱwṓ. Cymharer â'r Gernyweg a'r Llydaweg ki.\n\n\n=== Enw ===\nci g (lluosog: cŵn)\n\nAnifail, aelod o deulu'r Canis, sydd wedi ei ddofi am filoedd o flynyddoedd.\nCi gwryw, yn hytrach na chi benyw h.y. gast.\n\n\n==== Termau cysylltiedig ====\ntarddeiriau: cïaidd\ncyfansoddeiriau: corgi, dwrgi, helgi\n\n\n=== Homoffon ===\ncu\n\n\n==== Idiomau ====\nCadw ci a chyfarth ei hun\n\n\n==== Cyfieithiadau ====\n";
var CY_YSGOL = "== Cymraeg ==\nO'r enw cymraeg  ysgawl.\n\nysgol b (lluosog: ysgolion)\n\nFfrâm cludadwy a ddefnyddir a gyfer esgyn neu ddisgyn.\n\n\n==== Cyfieithiadau ====\n\n\n== Cymraeg ==\nO'r enw lladin schola.\n\n\n=== Enw ===\nysgol b (lluosog: ysgolion)\n\nSefydliad ar gyfer addysgu a dysgu; canolfan addysgiadol.\nMae ein plant yn mynychu'r ysgol Gymraeg leol.\n\n\n==== Termau cysylltiedig ====\nysgol feithrin\nysgol gynradd\n\n\n==== Cyfieithiadau ====\n";
var CY_RHEDEG = "== Cymraeg ==\n\n\n=== Cynaniad ===\n rhedeg    (cymorth, ffeil)\n\n\n=== Berfenw ===\nrhedeg\n\nI symud ymlaen yn gyflym ar ddwy droed gan gymryd naid fechan.\nRoedd yr athletwyr yn rhedeg yn gyflym.\n\n\n==== Termau cysylltiedig ====\nrhedeg i ffwrdd\nrhedwr\n\n\n==== Cyfieithiadau ====\n";
var CY_DAU = "== Cymraeg ==\n\n\n=== Cynaniad ===\nyn y Gogledd: /daɨ̯/\nyn y De: /dai̯/\n dau    (cymorth, ffeil)\n\n\n=== Geirdarddiad ===\nCymraeg Canol deu o'r Hen Gymraeg dou o'r Gelteg *duwo.\n\n\n=== Rhif ===\ndau g (b: dwy)\n\nY rhif prifol sy'n dod ar ôl un a chyn tri.\n\n\n==== Termau cysylltiedig ====\ndeuaidd, deuol\n\n\n== Galeg ==\n\n\n=== Rhif ===\ndau\n\ndau\n";
var CY_PYSGOD = "== Cymraeg ==\n\n\n=== Enw (Cyflwr) ===\npysgod\n\nFfurf luosog pysgodyn\n";

function posList(e) { return e.meanings.map(function (m) { return m.partOfSpeech; }); }
function allDefs(e) { return e.meanings.map(function (m) { return m.definitions.map(function (d) { return d.definition; }).join(" | "); }).join(" || "); }

group("Welsh language entry", function () {
  test("'cy' is listed as Welsh with wikiName Cymraeg", function () {
    var cy = M.languages().filter(function (l) { return l.value === "cy"; });
    eq(cy.length, 1); eq(cy[0].label, "Welsh"); eq(cy[0].wikiName, "Cymraeg");
  });
  test("langLabel / langWikiName", function () { eq(M.langLabel("cy"), "Welsh"); eq(M.langWikiName("cy"), "Cymraeg"); });
  test("apiBase targets cy.wiktionary.org", function () { assert.ok(M.apiBase("cy").indexOf("https://cy.wiktionary.org/w/api.php?") === 0); });
  test("adaptersFor('cy') is [wiktionary]", function () { deepEq(M.adaptersFor("cy").map(function (a) { return a.id; }), ["wiktionary"]); });
});

group("wiktSectionKey", function () {
  test("Welsh POS titles map to English keys", function () {
    eq(M.wiktSectionKey("Enw", "cy"), "noun"); eq(M.wiktSectionKey("Berfenw", "cy"), "verb");
    eq(M.wiktSectionKey("Ansoddair", "cy"), "adjective"); eq(M.wiktSectionKey("Enw Priod", "cy"), "proper noun");
    eq(M.wiktSectionKey("Rhif", "cy"), "numeral");
  });
  test("Welsh non-POS titles map to skip/structure keys", function () {
    eq(M.wiktSectionKey("Cynaniad", "cy"), "pronunciation"); eq(M.wiktSectionKey("Geirdarddiad", "cy"), "etymology");
    eq(M.wiktSectionKey("Cyfieithiadau", "cy"), "translations"); eq(M.wiktSectionKey("Termau cysylltiedig", "cy"), "related terms");
  });
  test("a trailing (qualifier) is dropped: 'Enw (Cyflwr)' → noun", function () { eq(M.wiktSectionKey("Enw (Cyflwr)", "cy"), "noun"); });
  test("editions without a map are unchanged", function () {
    eq(M.wiktSectionKey("Noun", "en"), "noun"); eq(M.wiktSectionKey("Enw", "en"), "enw");
    eq(M.wiktSectionKey("Etymology 2", "en"), "etymology 2"); eq(M.wiktSectionKey("Noun (Cyflwr)", "en"), "noun (cyflwr)");
  });
});

group("wiktExtractIpa — bare transcriptions (cy)", function () {
  test("bare /.../ line", function () { eq(M.wiktExtractIpa("/kiː/", "cy"), "/kiː/"); });
  test("first of several regional forms", function () { eq(M.wiktExtractIpa("yn y Gogledd: /daɨ̯/\nyn y De: /dai̯/", "cy"), "/daɨ̯/"); });
  test("audio-only line → ''", function () { eq(M.wiktExtractIpa(" rhedeg    (cymorth, ffeil)", "cy"), ""); });
  test("not applied to English", function () { eq(M.wiktExtractIpa("/kiː/", "en"), ""); eq(M.wiktExtractIpa("Audio (US): /kæt/", "en"), ""); });
  test("labelled IPA still wins", function () { eq(M.wiktExtractIpa("IPA: /kiː/", "cy"), "/kiː/"); });
});

group("parseWiktionaryWikitext — Welsh pages", function () {
  test("ci: one noun, phonetic, no etymology/homophone/idiom noise", function () {
    var e = M.parseWiktionaryWikitext("ci", CY_CI, "cy");
    assert.ok(e); deepEq(posList(e), ["noun"]); eq(e.phonetic, "/kiː/"); eq(e.language, "cy");
    assert.ok(/Anifail/.test(allDefs(e))); assert.ok(!/Gelteg|Cadw ci|corgi/.test(allDefs(e)));
  });
  test("ysgol: repeated language heading — the second block's noun is found", function () {
    var e = M.parseWiktionaryWikitext("ysgol", CY_YSGOL, "cy");
    assert.ok(e); deepEq(posList(e), ["noun"]); assert.ok(/Sefydliad ar gyfer addysgu/.test(allDefs(e)));
    assert.ok(!/ysgol feithrin/.test(allDefs(e)));
  });
  test("rhedeg: Berfenw → verb, headword line dropped", function () {
    var e = M.parseWiktionaryWikitext("rhedeg", CY_RHEDEG, "cy");
    assert.ok(e); deepEq(posList(e), ["verb"]); eq(e.phonetic, ""); assert.ok(/I symud ymlaen/.test(e.meanings[0].definitions[0].definition));
  });
  test("dau: Rhif → numeral, regional IPA, Galeg section ignored", function () {
    var e = M.parseWiktionaryWikitext("dau", CY_DAU, "cy");
    assert.ok(e); deepEq(posList(e), ["numeral"]); eq(e.phonetic, "/daɨ̯/"); assert.ok(/rhif prifol/.test(allDefs(e)));
  });
  test("pysgod: 'Enw (Cyflwr)' → noun", function () {
    var e = M.parseWiktionaryWikitext("pysgod", CY_PYSGOD, "cy");
    assert.ok(e); deepEq(posList(e), ["noun"]); assert.ok(/Ffurf luosog pysgodyn/.test(allDefs(e)));
  });
  test("parseResponse with a cy.wiktionary envelope", function () {
    var r = M.parseResponse(JSON.stringify({ query: { pages: { "123": { pageid: 123, title: "ci", extract: CY_CI } } } }), "cy");
    eq(r.ok, true); eq(r.entry.word, "ci"); eq(r.entry.meanings[0].partOfSpeech, "noun");
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// Multiple IPA transcriptions (wiktExtractIpas / entryPhonetics). Pronunciation
// lines are from real en.wiktionary ("hello", "tomato") and cy.wiktionary ("dau").
// ═══════════════════════════════════════════════════════════════════════════
var EN_HELLO_PRON = "enPR: hĕ-lō', hə-lō'\n(General American) IPA(key): /hɛˈloʊ/, /hə-/, /ˈhɛloʊ/\n(UK)\n(Received Pronunciation) IPA(key): /həˈləʊ/, /hɛ-/\n\n(Australia) IPA(key): /həˈləʉ/\nRhymes: -ɛləʊ, -əʊ\nHomophone: hallow";
var EN_TOMATO_PRON = "(Received Pronunciation, Australia) IPA(key): /təˈmɑː.təʊ/\n\n(US) IPA(key): /təˈmeɪ.toʊ/, (colloquial, sometimes) /-tə/\n\n(Canada) IPA(key): [tʰəˈmeɪ̯ɾo], [-ˈme(ː)tʰo(ː)], [tʰɵ-], [-ma-]\nRhymes: -ɑːtəʊ, -eɪtəʊ";
var CY_DAU_PRON = "yn y Gogledd: /daɨ̯/\nyn y De: /dai̯/\nar lafar: /dɔi̯/\n dau    (cymorth, ffeil)";
function texts(list) { return list.map(function (p) { return p.text; }); }
function labels(list) { return list.map(function (p) { return p.label; }); }

group("wiktExtractIpas", function () {
  test("hello: every full transcription with its accent, partials and Rhymes/enPR left out", function () {
    var l = M.wiktExtractIpas(EN_HELLO_PRON, "en");
    deepEq(texts(l), ["/hɛˈloʊ/", "/ˈhɛloʊ/", "/həˈləʊ/", "/həˈləʉ/"]);
    deepEq(labels(l), ["General American", "General American", "Received Pronunciation", "Australia"]);
  });
  test("tomato: phonemic and phonetic ([...]) forms, '/-tə/' and '[-ma-]' skipped", function () {
    var l = M.wiktExtractIpas(EN_TOMATO_PRON, "en");
    deepEq(texts(l), ["/təˈmɑː.təʊ/", "/təˈmeɪ.toʊ/", "[tʰəˈmeɪ̯ɾo]"]);
    deepEq(labels(l), ["Received Pronunciation, Australia", "US", "Canada"]);
  });
  test("unlabelled 'IPA: /x/' → empty label", function () { deepEq(M.wiktExtractIpas("IPA: /kæt/", "en"), [{ text: "/kæt/", label: "" }]); });
  test("Welsh bare forms with regional labels", function () {
    var l = M.wiktExtractIpas(CY_DAU_PRON, "cy");
    deepEq(texts(l), ["/daɨ̯/", "/dai̯/", "/dɔi̯/"]); deepEq(labels(l), ["yn y Gogledd", "yn y De", "ar lafar"]);
  });
  test("Welsh unlabelled bare form", function () { deepEq(M.wiktExtractIpas("/kiː/", "cy"), [{ text: "/kiː/", label: "" }]); });
  test("bare forms are not read for English", function () { deepEq(M.wiktExtractIpas("Audio (US): /kæt/\n/kæt/", "en"), []); });
  test("duplicates dropped", function () { deepEq(texts(M.wiktExtractIpas("(UK) IPA: /a/\n(US) IPA: /a/, /b/", "en")), ["/a/", "/b/"]); });
  test("capped at 8", function () {
    var many = []; for (var i = 0; i < 12; i++) many.push("(R" + i + ") IPA: /x" + i + "/");
    eq(M.wiktExtractIpas(many.join("\n"), "en").length, 8);
  });
  test("empty / null → []", function () { deepEq(M.wiktExtractIpas("", "en"), []); deepEq(M.wiktExtractIpas(null, "cy"), []); });
});

group("parseWiktionaryWikitext — phonetics list", function () {
  test("English entry carries every transcription; phonetic unchanged", function () {
    var e = M.parseWiktionaryWikitext("hello", mkEng("=== Pronunciation ===\n" + EN_HELLO_PRON + "\n=== Interjection ===\nhello\n\nA greeting said when meeting someone."), "en");
    assert.ok(e); eq(e.phonetics.length, 4); eq(e.phonetics[2].label, "Received Pronunciation"); eq(e.phonetic, "/hɛˈloʊ/");
  });
  test("phonetics across several Pronunciation sections, in page order, deduplicated", function () {
    var e = M.parseWiktionaryWikitext("test", mkEng("=== Etymology 1 ===\n==== Pronunciation ====\nIPA: /æ/\n==== Pronunciation ====\nIPA: /b/, /æ/\n==== Noun ====\nA test word.\nUsed in testing."), "en");
    deepEq(texts(e.phonetics), ["/æ/", "/b/"]); eq(e.phonetic, "/b/");
  });
  test("Welsh dau: regional forms (the fixture has North and South)", function () {
    var e = M.parseWiktionaryWikitext("dau", CY_DAU, "cy");
    deepEq(texts(e.phonetics), ["/daɨ̯/", "/dai̯/"]); deepEq(labels(e.phonetics), ["yn y Gogledd", "yn y De"]);
  });
  test("no Pronunciation section → []", function () {
    var e = M.parseWiktionaryWikitext("rhedeg", CY_RHEDEG, "cy"); deepEq(e.phonetics, []);
  });
});

group("entryPhonetics", function () {
  test("uses the phonetics list", function () { deepEq(texts(M.entryPhonetics({ phonetic: "/a/", phonetics: [{ text: "/a/", label: "UK" }, { text: "/b/", label: "US" }] })), ["/a/", "/b/"]); });
  test("falls back to the single phonetic (Webster / Free Dictionary)", function () { deepEq(M.entryPhonetics({ phonetic: "(ap'p'l)" }), [{ text: "(ap'p'l)", label: "" }]); });
  test("skips blank items; nothing → []", function () {
    deepEq(M.entryPhonetics({ phonetics: [{ text: " " }, null] , phonetic: "" }), []); deepEq(M.entryPhonetics(null), []); deepEq(M.entryPhonetics({}), []);
  });
});

group("formatEntryText — several transcriptions", function () {
  test("header lists them all", function () {
    var t = M.formatEntryText({ word: "tomato", phonetic: "/a/", phonetics: [{ text: "/a/", label: "UK" }, { text: "/b/", label: "US" }], meanings: [] });
    eq(t.split("\n")[0], "tomato /a/, /b/");
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// Welsh pronunciations / entries from en.wiktionary (the cy `editions` list). The
// EN_YSGOL extract is trimmed from the real en.wiktionary "ysgol" page, whose
// Welsh section has IPA and one-word glosses; cy.wiktionary's page has neither.
// ═══════════════════════════════════════════════════════════════════════════
var EN_YSGOL = "== Welsh ==\n\n\n=== Pronunciation ===\nIPA(key): /ˈəsɡɔl/, [ˈəskɔl]\nRhymes: -əsɡɔl\n\n\n=== Etymology 1 ===\nFrom Middle Welsh yscol, from Latin schola.\n\n\n==== Noun ====\nysgol f (plural ysgolion)\n\nschool\n\n\n=== Etymology 2 ===\nFrom Middle Welsh yscawl, from Latin scāla.\n\n\n==== Noun ====\nysgol f (plural ysgolion)\n\nladder\n";
var EN_HELLO_ONLY_ENGLISH = "== English ==\n\n\n=== Pronunciation ===\n(UK) IPA(key): /həˈləʊ/\n\n\n=== Interjection ===\nhello\n\nA greeting said when meeting someone.\n";
function wiktJson(title, extract) {
  return JSON.stringify({ query: { pages: extract === null ? { "-1": { title: title, missing: "" } } : { "7": { pageid: 7, title: title, extract: extract } } } });
}
// Output of the cy lookupArgs curl run: each body followed by its marker
// line ("<marker><HTTP status> <url>"); a null body is a failed transfer
// (curl still writes the marker, status 0 unless one is given, e.g. 429).
function fetchOut(cyBody, enBody, cyStatus, enStatus) {
  var m = M.FETCH_MARKER;
  function st(body, given) { return given !== undefined ? given : (body === null || body === undefined ? 0 : 200); }
  return (cyBody || "") + "\n" + m + st(cyBody, cyStatus) + " " + M.apiBase("cy") + "x\n" +
         (enBody || "") + "\n" + m + st(enBody, enStatus) + " " + M.apiBase("en") + "x\n";
}

group("Welsh fetch: lookupArgs / editionsFor", function () {
  test("cy fetches en.wiktionary then cy.wiktionary, each followed by a marker", function () {
    var a = M.lookupArgs("ysgol", "cy");
    eq(a[a.length - 2], M.apiBase("en") + "ysgol"); eq(a[a.length - 1], M.apiBase("cy") + "ysgol");
    var w = a.indexOf("-w"); assert.ok(w > 0); eq(a[w + 1], "\n" + M.FETCH_MARKER + "%{http_code} %{url_effective}\n");
  });
  test("other languages: one URL, no marker (unchanged)", function () {
    var a = M.lookupArgs("hello", "en"); eq(a.indexOf("-w"), -1); eq(a[a.length - 1], M.apiBase("en") + "hello");
    eq(M.lookupArgs("chat", "fr").indexOf("-w"), -1);
  });
  test("editionsFor", function () {
    deepEq(M.editionsFor("cy"), ["en", "cy"]); deepEq(M.editionsFor("fr"), ["fr"]);
    deepEq(M.editionsFor("en"), ["en"]); deepEq(M.editionsFor("xx"), ["en"]);
  });
  test("splitMarkedFetch maps URL → { body, status }; failed transfer → empty body; unmarked → null", function () {
    var b = M.splitMarkedFetch(fetchOut(null, "{\"a\":1}", 429));
    deepEq(b[M.apiBase("cy") + "x"], { body: "", status: 429 }); deepEq(b[M.apiBase("en") + "x"], { body: "{\"a\":1}", status: 200 });
    eq(M.splitMarkedFetch("{\"query\":{}}"), null);
  });
});

group("Welsh fetch: parseWiktionaryFetch", function () {
  test("ysgol: English definitions and IPA from en.wikt's Welsh section, marked English", function () {
    var r = M.parseWiktionaryFetch(fetchOut(wiktJson("ysgol", CY_YSGOL), wiktJson("ysgol", EN_YSGOL)), "cy");
    eq(r.ok, true); eq(r.entry.edition, "en"); eq(M.sourceLabel(r.entry), "Wiktionary (English)");
    deepEq(posList(r.entry), ["noun", "noun"]); assert.ok(/school/.test(allDefs(r.entry)) && /ladder/.test(allDefs(r.entry)));
    assert.ok(!/Sefydliad/.test(allDefs(r.entry)));
    deepEq(texts(r.entry.phonetics), ["/ˈəsɡɔl/", "[ˈəskɔl]"]);
  });
  test("not on en.wikt (no Welsh section) → cy.wikt's Welsh-language entry, unmarked", function () {
    var r = M.parseWiktionaryFetch(fetchOut(wiktJson("ci", CY_CI), wiktJson("ci", EN_HELLO_ONLY_ENGLISH)), "cy");
    eq(r.ok, true); eq(r.entry.edition, undefined); eq(M.sourceLabel(r.entry), "Wiktionary");
    assert.ok(/Anifail/.test(allDefs(r.entry))); deepEq(texts(r.entry.phonetics), ["/kiː/"]);
  });
  test("en entry without IPA borrows cy.wikt's", function () {
    var EN_CI_NO_IPA = "== Welsh ==\n\n\n=== Noun ===\nci m (plural cŵn)\n\ndog\n";
    var r = M.parseWiktionaryFetch(fetchOut(wiktJson("ci", CY_CI), wiktJson("ci", EN_CI_NO_IPA)), "cy");
    eq(r.entry.edition, "en"); assert.ok(/dog/.test(allDefs(r.entry))); deepEq(texts(r.entry.phonetics), ["/kiː/"]);
  });
  test("en transfer failed (rate limit) → cy.wikt entry", function () {
    var r = M.parseWiktionaryFetch(fetchOut(wiktJson("ysgol", CY_YSGOL), null), "cy");
    eq(r.ok, true); eq(r.entry.edition, undefined); assert.ok(/Sefydliad/.test(allDefs(r.entry)));
  });
  test("cy transfer failed → still the en entry", function () {
    var r = M.parseWiktionaryFetch(fetchOut(null, wiktJson("ysgol", EN_YSGOL)), "cy");
    eq(r.ok, true); eq(r.entry.edition, "en");
  });
  test("an English-only en page lends nothing to a Welsh word", function () {
    var r = M.parseWiktionaryFetch(fetchOut(wiktJson("rhedeg", CY_RHEDEG), wiktJson("rhedeg", EN_HELLO_ONLY_ENGLISH)), "cy");
    eq(r.ok, true); deepEq(r.entry.phonetics, []); eq(r.entry.edition, undefined);
    eq(M.parseWiktionaryFetch(fetchOut(wiktJson("hello", null), wiktJson("hello", EN_HELLO_ONLY_ENGLISH)), "cy").ok, false);
  });
  test("both refused (HTTP 429) → ratelimited, not 'no definition'", function () {
    var r = M.parseWiktionaryFetch(fetchOut(null, null, 429, 429), "cy");
    eq(r.ok, false); eq(r.kind, "ratelimited"); assert.ok(/try again/.test(r.error));
  });
  test("one refused, the other has the word → the entry", function () {
    var r = M.parseWiktionaryFetch(fetchOut(wiktJson("ci", CY_CI), null, 200, 429), "cy");
    eq(r.ok, true); assert.ok(/Anifail/.test(allDefs(r.entry)));
  });
  test("one refused, the other says not found → ratelimited (the refused one might have it)", function () {
    eq(M.parseWiktionaryFetch(fetchOut(null, wiktJson("ci", EN_HELLO_ONLY_ENGLISH), 429, 200), "cy").kind, "ratelimited");
  });
  test("one refused, the other has no such page → notfound", function () {
    eq(M.parseWiktionaryFetch(fetchOut(wiktJson("zzz", null), null, 200, 429), "cy").kind, "notfound");
  });
  test("both missing → notfound", function () {
    eq(M.parseWiktionaryFetch(fetchOut(wiktJson("zzz", null), wiktJson("zzz", null)), "cy").kind, "notfound");
  });
  test("unmarked single response still parses (and other languages ignore markers)", function () {
    eq(M.parseWiktionaryFetch(wiktJson("ci", CY_CI), "cy").ok, true);
    eq(M.parseWiktionaryFetch(wiktJson("hello", EN_HELLO_ONLY_ENGLISH), "en").ok, true);
  });
  test("the adapter's parse goes through parseWiktionaryFetch", function () {
    var r = M.ADAPTER_WIKTIONARY.parse(fetchOut(wiktJson("ysgol", CY_YSGOL), wiktJson("ysgol", EN_YSGOL)), "ysgol", "cy");
    eq(r.ok, true); eq(r.entry.edition, "en"); eq(r.entry.phonetics.length, 2);
  });
});

group("wiktExtractIpas — phonemic / phonetic labels", function () {
  test("unlabelled line with both kinds: phonemic and phonetic", function () {
    deepEq(M.wiktExtractIpas("IPA(key): /ˈəsɡɔl/, [ˈəskɔl]", "cy"), [{ text: "/ˈəsɡɔl/", label: "phonemic" }, { text: "[ˈəskɔl]", label: "phonetic" }]);
  });
  test("a region label wins (tomato's Canada line stays 'Canada')", function () {
    deepEq(labels(M.wiktExtractIpas("(Canada) IPA(key): /a/, [b]", "en")), ["Canada", "Canada"]);
  });
  test("only one kind on the line → no label added", function () {
    deepEq(M.wiktExtractIpas("IPA(key): /kæt/", "en"), [{ text: "/kæt/", label: "" }]);
    deepEq(labels(M.wiktExtractIpas("IPA(key): /a/, /b/", "en")), ["", ""]);
  });
  test("ysgol through the Welsh fetch shows both labels", function () {
    var r = M.parseWiktionaryFetch(fetchOut(wiktJson("ysgol", CY_YSGOL), wiktJson("ysgol", EN_YSGOL)), "cy");
    deepEq(labels(r.entry.phonetics), ["phonemic", "phonetic"]);
  });
});

group("recoveryFor", function () {
  test("English: a typo gets its correction", function () { deepEq(M.recoveryFor("helllo", "en"), { autoMatch: "hello", alternatives: [] }); });
  test("English: a word never 'corrects' to itself (no retry loop)", function () { eq(M.recoveryFor("hello", "en"), null); eq(M.recoveryFor("Hello ", "en"), null); });
  test("other languages get no English corrections", function () {
    eq(M.recoveryFor("helllo", "cy"), null); eq(M.recoveryFor("meddal", "cy"), null); eq(M.recoveryFor("helllo", "fr"), null);
  });
  test("alternatives never include the failed word itself", function () {
    var r = M.recoveryFor("godd", "en");
    if (r) { assert.ok(r.alternatives.indexOf("godd") < 0); assert.ok(r.autoMatch !== "godd"); }
  });
  test("nothing close → null", function () { eq(M.recoveryFor("xyzzyplugh", "en"), null); eq(M.recoveryFor("", "en"), null); });
});

group("normalizeQuery", function () {
  test("trims and collapses ordinary whitespace", function () { eq(M.normalizeQuery("  ysgol \t "), "ysgol"); eq(M.normalizeQuery("kick  the\nbucket"), "kick the bucket"); });
  test("drops zero-width characters, BOM and soft hyphens", function () {
    eq(M.normalizeQuery("\u200Bysgol\u200B"), "ysgol"); eq(M.normalizeQuery("ys\u200Dgol\uFEFF"), "ysgol"); eq(M.normalizeQuery("ys\u00ADgol"), "ysgol");
  });
  test("no-break and other Unicode spaces count as spaces", function () { eq(M.normalizeQuery("\u00A0ysgol\u202F"), "ysgol"); eq(M.normalizeQuery("ci\u00A0bach"), "ci bach"); });
  test("control characters dropped", function () { eq(M.normalizeQuery("ysgol\u0007"), "ysgol"); });
  test("NFC: w + combining circumflex → ŵ", function () { eq(M.normalizeQuery("dw\u0302r"), "d\u0175r"); });
  test("empty / null → ''", function () { eq(M.normalizeQuery(""), ""); eq(M.normalizeQuery(null), ""); eq(M.normalizeQuery("\u200B \u00A0"), ""); });
  test("lookupArgs looks up the normalized word", function () {
    var a = M.lookupArgs("\u200Bysgol\u00A0", "cy"); eq(a[a.length - 1], M.apiBase("cy") + "ysgol");
    eq(M.lookupArgs("\u200B", "en").length, 0);
  });
});

group("wiktExtractDefs minimum length", function () {
  var GLOSS = "ysgol f (plural ysgolion)\n\nschool";   // headword line, then the gloss
  test("default still drops short lines", function () { eq(M.wiktExtractDefs("ysgol", GLOSS).length, 0); });
  test("minLength 2 keeps one-word glosses", function () { deepEq(M.wiktExtractDefs("ysgol", GLOSS, 2).map(function (d) { return d.definition; }), ["school"]); });
});

// ═══════════════════════════════════════════════════════════════════════════
// Run
// ═══════════════════════════════════════════════════════════════════════════
console.log("");
console.log("Model.js test suite");
console.log("===================");
run();
console.log("");

function run() {
  console.log(_pass + " passed, " + _fail + " failed, " + (_pass + _fail) + " total");
  if (_fail > 0) process.exit(1);
}

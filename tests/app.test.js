// Loads js/app.js with stand-ins for the browser to check sync merging and Claude lookups.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

function loadApp() {
  const elements = {};
  const el = (id) => (elements[id] ??= {
    id, innerHTML: "", value: "", textContent: "", style: {}, disabled: false,
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    addEventListener() {}, querySelector: () => null, querySelectorAll: () => [],
    appendChild() {}, after() {}, setAttribute() {},
  });
  const store = {};
  const ctx = {
    console, setTimeout, clearTimeout, AbortController, URLSearchParams, JSON, Promise, Date, Math,
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    document: { getElementById: el, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, createElement: () => el("tmp" + Math.random()), body: el("body") },
    window: { addEventListener() {}, location: { search: "", pathname: "/" }, history: { replaceState() {} } },
    navigator: {}, location: { protocol: "https:", hostname: "x" },
    fetch: async () => { throw new Error("no network in tests"); },
    confirm: () => false,
  };
  vm.createContext(ctx);
  const code = fs.readFileSync("js/data.js", "utf8") + "\n" + fs.readFileSync("js/app.js", "utf8") +
    "\n;globalThis.__t = { state, mergeKnownWords, mergeCustomWords, renderLookupForm, lookupWord, fetchClaudeEntry, pullAndRefresh };";
  vm.runInContext(code, ctx);
  return { ...ctx.__t, ctx, elements, store };
}

test("un-marking a word on one device carries to the other", () => {
  const { state, mergeKnownWords } = loadApp();
  state.knownWords.add("abscond"); state.knownChangedAt.abscond = 1000;
  mergeKnownWords({ knownWords: [], knownChangedAt: { abscond: 2000 } });
  assert.equal(state.knownWords.has("abscond"), false);
});

test("a newer local change isn't undone by an older remote one", () => {
  const { state, mergeKnownWords } = loadApp();
  state.knownChangedAt.abscond = 3000;
  mergeKnownWords({ knownWords: ["abscond"], knownChangedAt: { abscond: 2000 } });
  assert.equal(state.knownWords.has("abscond"), false);
});

test("Known words saved before timestamps still sync as before", () => {
  const { state, mergeKnownWords } = loadApp();
  mergeKnownWords({ knownWords: ["maverick"] });
  assert.equal(state.knownWords.has("maverick"), true);
});

test("an edited entry replaces the older copy, and new ones are added", () => {
  const { state, mergeCustomWords } = loadApp();
  state.customWords.push({ id: "lookup_x", mnemonic: "old", updatedAt: 1 });
  mergeCustomWords([{ id: "lookup_x", mnemonic: "new", updatedAt: 2 }, { id: "lookup_y", mnemonic: "y" }]);
  assert.equal(state.customWords.find(w => w.id === "lookup_x").mnemonic, "new");
  assert.equal(state.customWords.length, 2);
  mergeCustomWords([{ id: "lookup_x", mnemonic: "older", updatedAt: 1 }]);
  assert.equal(state.customWords.find(w => w.id === "lookup_x").mnemonic, "new");
});

test("a Claude entry fills the Lookup form, even when the dictionary has nothing", () => {
  const { renderLookupForm, elements } = loadApp();
  renderLookupForm("phlegmatic", null, "", {
    pronunciation: "fleg-MAT-ik", partOfSpeech: ["adjective"], definition: "Calm & unemotional.",
    forms: [{ partOfSpeech: "adverb", form: "phlegmatically" }], etymology: "Greek phlegma.",
    mnemonic: "Too much <phlegm>.", examples: ["One.", "Two.", "Three."],
  });
  const html = elements["lookup-result"].innerHTML;
  assert.match(html, /fleg-MAT-ik/);
  assert.match(html, /Calm &amp; unemotional/);
  assert.match(html, /✨ Claude/);
  assert.match(html, /Too much &lt;phlegm&gt;\./);          // escaped in the textarea
  assert.ok(!html.includes("Three."));                         // two examples only
  assert.ok(!html.includes("Open <strong"));                  // no "paste from claude.ai" hint
});

test("without a Claude entry, the form looks as before", () => {
  const { renderLookupForm, elements } = loadApp();
  renderLookupForm("cogent", [{ word: "cogent", phonetic: "/x/", meanings: [{ partOfSpeech: "adjective", definitions: [{ definition: "convincing", example: "a cogent case" }] }] }], "");
  const html = elements["lookup-result"].innerHTML;
  assert.match(html, /convincing/);
  assert.match(html, /from dictionary/);
  assert.match(html, /claude\.ai/);
});

test("a refused passcode comes back as a readable message", async () => {
  const { ctx, fetchClaudeEntry } = loadApp();
  ctx.fetch = async () => ({ ok: false, json: async () => ({ error: "The passcode was refused. Check it in Settings." }) });
  await assert.rejects(fetchClaudeEntry("x", "bad"), /passcode was refused/);
});

test("coming back to the app pulls a word added on another device", async () => {
  const { state, pullAndRefresh, ctx, store } = loadApp();
  store.vf_sync_token = "t"; store.vf_sync_gist_id = "g";
  const remote = { customWords: [{ id: "lookup_peripatetic", word: "peripatetic", definition: "travelling from place to place", mnemonic: "m", examples: [], updatedAt: 5 }] };
  ctx.renderLearnView = ctx.renderLedger = ctx.updateHeaderStats = () => {}; // the stand-in page has no word card
  ctx.fetch = async () => ({ ok: true, json: async () => ({ files: { "vocabforge-sync.json": { content: JSON.stringify(remote) } } }) });
  assert.equal(await pullAndRefresh(), true);
  assert.ok(state.customWords.some(w => w.word === "peripatetic"));
});

test("no pull without a sync token, or during a quiz", async () => {
  const { state, pullAndRefresh, store } = loadApp();
  assert.equal(await pullAndRefresh(), false);
  store.vf_sync_token = "t"; state.quiz.active = true;
  assert.equal(await pullAndRefresh(), false);
});

test("with only a passcode, sync goes through the app's server", async () => {
  const { state, pullAndRefresh, ctx, store } = loadApp();
  store.vf_entry_passcode = "open-sesame";
  ctx.renderLearnView = ctx.renderLedger = ctx.updateHeaderStats = () => {};
  const seen = [];
  ctx.fetch = async (url, init) => {
    seen.push({ url, body: JSON.parse(init.body) });
    return { ok: true, json: async () => ({ data: { customWords: [{ id: "lookup_laconic", word: "laconic", updatedAt: 1 }] } }) };
  };
  assert.equal(await pullAndRefresh(), true);
  assert.equal(seen[0].url, "api/sync");
  assert.equal(seen[0].body.action, "pull");
  assert.ok(state.customWords.some(w => w.word === "laconic"));
});

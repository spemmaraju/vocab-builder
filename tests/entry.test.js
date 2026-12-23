// Checks the /api/entry server function with a stand-in for Claude, so no real request is sent.
import test from "node:test";
import assert from "node:assert/strict";
import handler, { deps } from "../api/entry.js";

const ENTRY = {
  notAWord: false, pronunciation: "fleg-MAT-ik", partOfSpeech: ["adjective"],
  definition: "Calm and unemotional.", forms: [{ partOfSpeech: "adjective", form: "phlegmatic" }],
  etymology: "Greek phlegma.", mnemonic: "Too much phlegm makes you phlegmatic.",
  examples: ["He stayed phlegmatic.", "She shrugged phlegmatically."],
};

function fakeRes() {
  return {
    statusCode: 200, body: null, headers: {},
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
    setHeader(k, v) { this.headers[k] = v; },
  };
}
let lastRequest;
function useClaude(response) {
  deps.makeClient = () => ({ beta: { messages: { create: async (req) => { lastRequest = req; return response; } } } });
}
const ok = { stop_reason: "end_turn", content: [{ type: "thinking", thinking: "" }, { type: "text", text: JSON.stringify(ENTRY) }] };

test.beforeEach(() => { process.env.ANTHROPIC_API_KEY = "test-key"; process.env.VF_PASSCODE = "open-sesame"; useClaude(ok); });

test("returns the entry for the right passcode", async () => {
  const res = fakeRes();
  await handler({ method: "POST", body: { word: "phlegmatic", passcode: "open-sesame" } }, res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.entry, ENTRY);
  assert.equal(lastRequest.model, "claude-opus-5-5");
  assert.equal(lastRequest.fallbacks, "default");
  assert.equal(lastRequest.output_config.format.type, "json_schema");
  assert.match(lastRequest.messages[0].content, /phlegmatic/);
});

test("refuses a wrong or missing passcode without calling Claude", async () => {
  for (const passcode of ["nope", undefined]) {
    lastRequest = null;
    const res = fakeRes();
    await handler({ method: "POST", body: { word: "phlegmatic", passcode } }, res);
    assert.equal(res.statusCode, 401);
    assert.equal(lastRequest, null);
  }
});

test("says it isn't set up when the key or passcode is missing on the server", async () => {
  delete process.env.VF_PASSCODE;
  const res = fakeRes();
  await handler({ method: "POST", body: { word: "x", passcode: "open-sesame" } }, res);
  assert.equal(res.statusCode, 503);
});

test("rejects anything that isn't a short word", async () => {
  for (const word of ["", "<script>", "a".repeat(60), 42]) {
    const res = fakeRes();
    await handler({ method: "POST", body: { word, passcode: "open-sesame" } }, res);
    assert.equal(res.statusCode, 400);
  }
});

test("only accepts POST", async () => {
  const res = fakeRes();
  await handler({ method: "GET" }, res);
  assert.equal(res.statusCode, 405);
});

test("handles a refusal, a cut-off answer and a non-word", async () => {
  useClaude({ stop_reason: "refusal", content: [] });
  let res = fakeRes(); await handler({ method: "POST", body: { word: "test", passcode: "open-sesame" } }, res);
  assert.equal(res.statusCode, 422);
  useClaude({ stop_reason: "max_tokens", content: [] });
  res = fakeRes(); await handler({ method: "POST", body: { word: "test", passcode: "open-sesame" } }, res);
  assert.equal(res.statusCode, 502);
  useClaude({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ ...ENTRY, notAWord: true }) }] });
  res = fakeRes(); await handler({ method: "POST", body: { word: "blorft", passcode: "open-sesame" } }, res);
  assert.equal(res.statusCode, 404);
});

test("turns an API error into a plain message", async () => {
  deps.makeClient = () => ({ beta: { messages: { create: async () => { throw new Error("boom"); } } } });
  const res = fakeRes();
  await handler({ method: "POST", body: { word: "test", passcode: "open-sesame" } }, res);
  assert.equal(res.statusCode, 502);
  assert.ok(!JSON.stringify(res.body).includes("test-key"));
});

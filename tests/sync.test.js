// Checks the /api/sync server function with a stand-in for GitHub, so no real request is sent.
import test from "node:test";
import assert from "node:assert/strict";
import handler, { deps } from "../api/sync.js";

function fakeRes() {
  return {
    statusCode: 200, body: null, headers: {},
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
    setHeader(k, v) { this.headers[k] = v; },
  };
}
const json = (body, ok = true, status = 200) => ({ ok, status, json: async () => body, text: async () => JSON.stringify(body) });
let calls;
function useGitHub(gists, gistContent) {
  calls = [];
  deps.fetch = async (url, init = {}) => {
    calls.push({ url, method: init.method || "GET", body: init.body, auth: init.headers?.Authorization });
    if (url.includes("/gists?")) return json(gists);
    if (url.endsWith("/gists/abc") && (init.method || "GET") === "GET") return json({ files: { "vocabforge-sync.json": { content: gistContent } } });
    return json({ id: "new" });
  };
}
test.beforeEach(() => { process.env.VF_GIST_TOKEN = "gh-test"; process.env.VF_PASSCODE = "open-sesame"; delete process.env.VF_GIST_ID; });

test("pull returns the Gist's data with the right passcode", async () => {
  useGitHub([{ id: "abc", files: { "vocabforge-sync.json": {} } }], JSON.stringify({ customWords: [{ id: "x", word: "peripatetic" }] }));
  const res = fakeRes();
  await handler({ method: "POST", body: { action: "pull", passcode: "open-sesame" } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.customWords[0].word, "peripatetic");
  assert.equal(calls[0].auth, "Bearer gh-test");
});

test("a wrong passcode is refused before GitHub is called", async () => {
  useGitHub([], "{}");
  const res = fakeRes();
  await handler({ method: "POST", body: { action: "pull", passcode: "nope" } }, res);
  assert.equal(res.statusCode, 401);
  assert.equal(calls.length, 0);
});

test("push updates the existing Gist", async () => {
  useGitHub([{ id: "abc", files: { "vocabforge-sync.json": {} } }], "{}");
  const res = fakeRes();
  await handler({ method: "POST", body: { action: "push", passcode: "open-sesame", data: { customWords: [] } } }, res);
  assert.equal(res.statusCode, 200);
  const write = calls.find((c) => c.method === "PATCH");
  assert.ok(write.url.endsWith("/gists/abc"));
  assert.ok(JSON.parse(write.body).files["vocabforge-sync.json"].content.includes("customWords"));
});

test("push creates a private Gist when none exists", async () => {
  useGitHub([], "{}");
  const res = fakeRes();
  await handler({ method: "POST", body: { action: "push", passcode: "open-sesame", data: { customWords: [] } } }, res);
  const create = calls.find((c) => c.method === "POST");
  assert.equal(JSON.parse(create.body).public, false);
});

test("says sync isn't set up when the token is missing", async () => {
  delete process.env.VF_GIST_TOKEN;
  const res = fakeRes();
  await handler({ method: "POST", body: { action: "pull", passcode: "open-sesame" } }, res);
  assert.equal(res.statusCode, 503);
});

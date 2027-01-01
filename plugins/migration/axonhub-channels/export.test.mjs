import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { channelFile, inspectChannel, MAX_CHANNELS, readBatch } from "./ui/export.js";

const read = (name) => readFile(new URL(name, import.meta.url), "utf8");
const example = JSON.parse(await read("./example.wivchannels"));
const [demo] = example.channels;
const page = (nodes, totalCount = nodes.length, endCursor = null) => ({
  data: {
    channels: {
      totalCount,
      edges: nodes.map((node) => ({ node })),
      pageInfo: { hasNextPage: endCursor !== null, endCursor },
    },
  },
});

test("the AxonHub v1 UI only asks for read_channels and emits the shared import fixture", async () => {
  const manifest = JSON.parse(await read("./manifest.json"));
  assert.equal(manifest.pluginApiVersion, 1);
  assert.equal(manifest.axonhubVersion, "^1.0.0");
  assert.deepEqual(manifest.permissions, ["read_channels"]);
  assert.deepEqual(Object.keys(manifest.ui), ["pages"]);
  for (const key of ["network", "tasks", "events", "hooks", "server", "configSchema"]) {
    assert.equal(Object.hasOwn(manifest, key), false);
  }
  assert.match(await read(manifest.ui.pages[0].entry), /src="\.\.\/_axonhub\/bridge\.js"/);
  for (const file of ["./ui/app.js", "./ui/export.js"]) {
    assert.doesNotMatch(await read(file), /\b(fetch|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|innerHTML|console)\b/);
  }

  const row = { ...demo };
  for (const key of ["credentials", "disabledAPIKeys", "remark", "settings", "errorMessage", "endpoints"]) {
    Object.defineProperty(row, key, { enumerable: true, get() { throw new Error("unexpected field read"); } });
  }
  const result = await readBatch({
    graphql(query, variables) {
      assert.match(query, /^query WivreChannelExport/);
      assert.deepEqual(query.match(/node\s*\{([^{}]+)\}/)[1].trim().split(/\s+/), Object.keys(demo));
      assert.deepEqual(variables, { first: 50, after: null });
      return page([row]);
    },
  });
  assert.deepEqual(result.rows, [{ channel: demo }]);
  assert.equal(result.next, null);
  assert.deepEqual(JSON.parse(await channelFile([row]).text()), example);
});

test("invalid URLs are never displayed or copied, even when a user supplies a query or a path instead of a key field", () => {
  const host = "https://api.example.test";
  for (const baseURL of [
    null, "", "/v1", "file:///v1", "javascript:void(0)", "https:////example.test", "https://user:pass@example.test",
    "https://@example.test", "https://api.example.test:99999", "https://a.example.test\\private",
    host + "/v1?", host + "/v1?api_key=demo", host + "/v1#", host + "/v1#fragment", host + "/%2e%2e",
    host + "/../v1", host + "/./v1", host + "//v1", host + "/token/sample", host + "/sk-abcdefghij",
    host + "/{token}", host + "/$USER", host + "/a;b", host + "/" + "a".repeat(32),
  ]) {
    assert.deepEqual(inspectChannel({ ...demo, baseURL }), { name: demo.name, reason: "address" });
    assert.throws(() => channelFile([{ ...demo, baseURL }]), /invalid/);
  }
  for (const baseURL of ["http://localhost:11434/v1", "http://[::1]:8090/", host + "/api/v1beta", host]) {
    assert.equal(inspectChannel({ ...demo, baseURL }).channel.baseURL, baseURL);
  }
  for (const type of ["commandcode", "commandcode_anthropic"]) {
    assert.equal(inspectChannel({ ...demo, type, baseURL: "http://localhost/" }).reason, "address");
  }
  const type = "xai_subscription";
  assert.equal(inspectChannel({ ...demo, type }).reason, "address");
  assert.ok(inspectChannel({ ...demo, type, baseURL: "https://cli-chat-proxy.grok.com/v1" }).channel);
});

test("invalid entries only return safe labels, displayable names and generic reasons", () => {
  for (const name of ["   ", 123, "x".repeat(256), "a\u202eb", "<script>", "x\u0007", "a\ud800",
    "Bearer demo", "apiKey: sample", "sk-abcdefgh", "eyJdemo.sample.example"]) {
    assert.deepEqual(inspectChannel({ ...demo, name }), { reason: "identity" });
  }
  for (const supportedModels of [null, [], [" "], ["model", "token=demo"], [{}]]) {
    assert.deepEqual(inspectChannel({ ...demo, supportedModels }), { name: demo.name, reason: "models" });
  }
  for (const bad of [{ tags: ["secret: demo"] }, { orderingWeight: -1 }, { orderingWeight: 101 },
    { orderingWeight: 0.5 }, { status: "other" }]) {
    assert.deepEqual(inspectChannel({ ...demo, ...bad }), { name: demo.name, reason: "metadata" });
  }
  const row = inspectChannel({ ...demo, name: "  示例  ", tags: null, status: "archived",
    supportedModels: ["model", "model "], defaultTestModel: "removed" });
  assert.deepEqual(row.channel, { ...demo, name: "示例", status: "archived", tags: [], supportedModels: ["model"], defaultTestModel: "model" });
});

test("an incomplete response, a GraphQL error, a changing count or a stale cursor invalidates the entire batch", async () => {
  for (const broken of [
    null, {}, page([null]), page([], 2, "c1"), page([demo], 2, "extra"), page([demo], 3, "c1"),
    { ...page([demo], 2), errors: [{ message: "private diagnostic" }] },
  ]) {
    const replies = [page([demo], 2, "c1"), broken];
    await assert.rejects(readBatch({ graphql: () => replies.shift() }), /read|changed|cursor/);
  }
  await assert.rejects(readBatch({ graphql: () => page([demo], 3, "stale") }), /cursor/);
  assert.deepEqual((await readBatch({ graphql: () => page([]) })).rows, []);
});

test("cursor pagination continues after a full batch without silently truncating larger installations", async () => {
  const total = MAX_CHANNELS + 2;
  const bridge = {
    graphql(_, { after, first }) {
      const start = Number(after);
      const nodes = Array.from({ length: Math.min(first, total - start) }, (_, i) => ({ ...demo, name: String(start + i) }));
      const end = start + nodes.length;
      return page(nodes, total, end < total ? String(end) : null);
    },
  };
  const batch = await readBatch(bridge);
  assert.equal(batch.rows.length, MAX_CHANNELS);
  assert.deepEqual(batch.next, { after: String(MAX_CHANNELS), offset: MAX_CHANNELS, total });
  const last = await readBatch(bridge, batch.next);
  assert.deepEqual(last.rows.map((r) => r.channel.name), ["1000", "1001"]);
  assert.equal(last.next, null);
});

test("each file enforces selection, normalized names and the UTF-8 byte limit", () => {
  assert.throws(() => channelFile([]), /count/);
  assert.throws(() => channelFile(Array(MAX_CHANNELS + 1).fill(demo)), /count/);
  assert.throws(() => channelFile([demo, { ...demo, name: "ＤＥＭＯ" }]), /duplicate/);
  const supportedModels = Array.from({ length: 10 }, (_, i) => "测".repeat(200) + i);
  const rows = Array.from({ length: MAX_CHANNELS }, (_, i) => ({ ...demo, name: String(i), supportedModels }));
  assert.throws(() => channelFile(rows), /size/);
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createContext, runInContext } from "node:vm";

const script = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "bridge.js"), "utf8");
const origin = "http://127.0.0.1:8090";

class MessageEvent {
  constructor(type, init = {}) {
    this.type = type;
    this.data = init.data;
    this.source = init.source;
    this.origin = init.origin;
  }
}

function createStyle() {
  const values = new Map();
  return {
    values,
    setProperty(name, value) {
      values.set(name, value);
    },
    removeProperty(name) {
      values.delete(name);
    },
  };
}

function setup() {
  const sent = [];
  const timers = [];
  let timerSeq = 0;
  const listeners = new Map();
  const style = createStyle();
  const document = Object.assign(new EventTarget(), { documentElement: { style }, hidden: false });
  const downloads = [];
  const blobs = new Map();
  class LocalURL extends URL {
    static createObjectURL(blob) {
      const url = "blob:null/" + (downloads.length + 1);
      blobs.set(url, blob);
      return url;
    }
    static revokeObjectURL(url) { blobs.delete(url); }
  }
  document.body = { append(anchor) { anchor.attached = true; } };
  document.createElement = (tag) => {
    assert.equal(tag, "a");
    return {
      click() {
        assert.equal(this.attached, true);
        downloads.push({ anchor: this, blob: blobs.get(this.href) });
      },
      remove() { this.attached = false; },
    };
  };
  const window = {
    location: { href: `${origin}/admin/plugin-ui/token-value/ui/overview/index.html` },
    navigator: { userActivation: { isActive: false } },
    addEventListener(type, fn) {
      if (!listeners.has(type)) {
        listeners.set(type, new Set());
      }
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    dispatchEvent(event) {
      for (const fn of [...(listeners.get(event.type) ?? [])]) {
        fn(event);
      }
    },
    setTimeout(fn, ms) {
      const id = ++timerSeq;
      timers.push({ id, fn, ms });
      return id;
    },
    clearTimeout(id) {
      const index = timers.findIndex((timer) => timer.id === id);
      if (index >= 0) {
        timers.splice(index, 1);
      }
    },
    queueMicrotask(fn) {
      queueMicrotask(fn);
    },
  };
  window.parent = {
    postMessage(data, targetOrigin) {
      sent.push({ data, origin: targetOrigin });
    },
  };
  const sandbox = {
    window,
    document,
    URL: LocalURL,
    Blob,
    TextEncoder,
    Promise,
    queueMicrotask,
  };
  createContext(sandbox);
  runInContext(script, sandbox, { filename: "bridge.js" });
  return {
    window,
    document,
    downloads,
    blobs,
    style,
    sent,
    advance(ms) {
      const due = timers.filter((timer) => timer.ms <= ms);
      for (const timer of due) {
        const index = timers.indexOf(timer);
        if (index >= 0) {
          timers.splice(index, 1);
        }
      }
      for (const timer of due) {
        timer.fn();
      }
    },
  };
}

const initPayload = {
  theme: "dark",
  colorScheme: "zinc",
  locale: "en",
  projectId: 3,
  page: "main",
  panel: null,
  slot: null,
  config: { threshold: 1 },
  canWriteKV: false,
};

function deliver(env, data, source = env.window.parent, eventOrigin = origin) {
  env.window.dispatchEvent(new MessageEvent("message", {
    data,
    source,
    origin: eventOrigin,
  }));
}

function initMessage(sessionId = "sess-1") {
  return {
    protocol: "axonhub.plugin-ui",
    version: 1,
    type: "init",
    sessionId,
    payload: initPayload,
  };
}

async function handshake(env, sessionId = "sess-1", overrides = {}) {
  const pending = env.window.axonhub.ready();
  deliver(env, { ...initMessage(sessionId), payload: { ...initPayload, ...overrides } });
  return pending;
}

function calls(env) {
  return env.sent.filter((message) => message.data.type === "call");
}

function json(value) {
  return JSON.parse(JSON.stringify(value));
}

function reply(id, body, sessionId = "sess-1") {
  return {
    protocol: "axonhub.plugin-ui",
    version: 1,
    type: "reply",
    sessionId,
    id,
    ...body,
  };
}

test("v1 aliases negotiate only implemented features, independently of grants", async () => {
  const env = setup();
  const sdk = env.window.wivre;
  assert.equal(sdk, env.window.axonhub);
  assert.equal(sdk.supports("graphql"), false);
  const pending = sdk.getCapabilities();
  const init = await handshake(env, "sess-1", {
    pluginId: "example.notes",
    features: { graphql: 2, fetch: 0, toast: "1", closeDialog: 1, unrecognized: 1 },
  });
  const caps = await pending;
  assert.equal(env.sent.length, 1);
  assert.equal(init.capabilities, caps);
  assert.equal(caps.protocolVersion, 1);
  assert.equal(caps.canWriteKV, false);
  assert.ok(Object.isFrozen(caps) && Object.isFrozen(caps.features) && Object.isFrozen(caps.limits));
  assert.equal(caps.limits.fileBytes, 5 * 1024 * 1024);
  assert.equal(caps.limits.kvValueBytes, 256 * 1024);
  assert.equal(caps.limits.kvPageSize, 100);
  assert.equal(caps.limits.kvTTLSeconds, 90 * 86400);
  assert.equal("features" in init, false);
  for (const name of ["context", "theme", "lifecycle", "i18n", "files", "graphql", "kv", "tables"]) {
    assert.equal(sdk.supports(name), true);
    assert.equal(sdk.supports(name, 2), false);
  }
  for (const name of ["closeDialog", "fetch", "toast", "navigate", "constructor", "__proto__", "unrecognized"]) {
    assert.equal(sdk.supports(name), false);
  }
  for (const version of [0, -1, 1.5, NaN, "1", null]) assert.equal(sdk.supports("kv", version), false);
  await assert.rejects(sdk.fetch("https://example.com"), { code: "UNSUPPORTED" });
  await assert.rejects(sdk.closeDialog(), { code: "UNSUPPORTED" });
  assert.equal(calls(env).length, 0);
});

test("legacy hosts keep v1 methods, and dialog close requires a negotiated action", async () => {
  const action = { page: null, action: "quick", slot: "app.header.actions", projectId: null };
  const legacy = setup();
  const old = await handshake(legacy, "sess-1", action);
  assert.equal(old.pluginId, null);
  for (const name of ["graphql", "fetch", "navigate", "toast"]) assert.equal(legacy.window.axonhub.supports(name), true);
  await assert.rejects(legacy.window.wivre.closeDialog(), { code: "UNSUPPORTED" });
  const env = setup();
  const sdk = env.window.wivre;
  const pending = sdk.closeDialog();
  await handshake(env, "sess-1", { ...action, features: { closeDialog: 1 } });
  assert.equal(sdk.supports("closeDialog"), true);
  assert.equal(sdk.supports("tables"), false);
  await assert.rejects(sdk.kv.get("note"), { code: "UNSUPPORTED" });
  const sent = calls(env)[0].data;
  assert.equal(sent.method, "closeDialog");
  assert.deepEqual(json(sent.params), {});
  deliver(env, reply(sent.id, { ok: true, result: null }));
  await pending;
});

test("context follows visibility and accepted themes without leaking configuration or session data", async () => {
  const env = setup();
  const sdk = env.window.wivre;
  const seen = [];
  const off = sdk.onContext((ctx) => seen.push(ctx));
  let disposed = 0;
  sdk.onDispose(() => disposed++);
  sdk.onDispose(() => disposed++)();
  assert.equal(env.sent.length, 0);
  const context = sdk.getContext();
  const init = await handshake(env, "sess-1", { pluginId: "example.notes", locale: "ja", config: { key: "******" } });
  assert.equal(await context, seen[0]);
  assert.equal(env.document.documentElement.lang, "ja");
  assert.ok(Object.isFrozen(seen[0]) && Object.isFrozen(seen[0].tokens));
  assert.deepEqual(json(seen[0]), {
    pluginId: "example.notes", locale: "ja", projectId: 3, page: "main", action: null, slot: null,
    visible: true, theme: "dark", colorScheme: "zinc", tokens: {}, canWriteKV: false,
  });
  env.document.hidden = true;
  env.document.dispatchEvent(new Event("visibilitychange"));
  env.document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(seen.length, 2);
  assert.equal(seen[1].visible, false);
  const theme = { ...initMessage(), type: "theme", payload: { theme: "light", colorScheme: "slate", tokens: { "--card": "red", "--other": "blue" } } };
  deliver(env, { ...theme, sessionId: "old" });
  deliver(env, theme, {}, origin);
  assert.equal(seen.length, 2);
  deliver(env, theme);
  assert.equal(seen.length, 3);
  assert.deepEqual(json((await sdk.getContext()).tokens), { "--card": "red" });
  assert.equal(init.theme, "dark");
  let late;
  sdk.onContext((ctx) => { late = ctx; });
  await Promise.resolve();
  assert.equal(late, seen[2]);
  off();
  env.document.hidden = false;
  env.document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(late.visible, true);
  assert.equal(seen.length, 3);
  env.window.dispatchEvent({ type: "pagehide" });
  env.window.__axonhubDispose();
  assert.equal(disposed, 1);
  assert.equal(sdk.supports("theme"), false);
  await assert.rejects(sdk.getContext(), { code: "DISPOSED" });
  await assert.rejects(sdk.getCapabilities(), { code: "DISPOSED" });
});

test("nested subscriptions deliver once and a listener can cancel a queued notification", async () => {
  const env = setup();
  const sdk = env.window.wivre;
  let initial = 0, themes = 0, cancelled = 0;
  sdk.onContext(() => sdk.onInit(() => initial++));
  sdk.onInit(() => sdk.onTheme(() => themes++));
  const off = sdk.onDispose(() => cancelled++);
  off();
  await handshake(env);
  sdk.onContext(() => cancelled++)();
  await Promise.resolve();
  assert.equal(initial, 1);
  assert.equal(themes, 1);
  env.window.__axonhubDispose();
  assert.equal(cancelled, 0);
});

test("duplicate ready sends one hello and returns the same promise", async () => {
  const env = setup();
  const first = env.window.axonhub.ready();
  const second = env.window.axonhub.ready();
  assert.equal(first, second);
  const hellos = env.sent.filter((message) => message.data.type === "hello");
  assert.equal(hellos.length, 1);
  assert.equal(hellos[0].origin, origin);
  assert.deepEqual(json(hellos[0].data), {
    protocol: "axonhub.plugin-ui",
    version: 1,
    type: "hello",
  });

  deliver(env, initMessage());
  const init = await first;
  assert.equal(init.page, "main");
  assert.equal(init.theme, "dark");
  assert.equal(env.sent.filter((message) => message.data.type === "hello").length, 1);
  assert.equal(env.window.axonhub.ready(), first);
});

test("late onInit receives the cached init and unsubscribe stops later calls", async () => {
  const env = setup();
  let early = 0;
  const removeEarly = env.window.axonhub.onInit(() => {
    early += 1;
  });
  removeEarly();
  await handshake(env);
  assert.equal(early, 0);

  let late = null;
  const removeLate = env.window.axonhub.onInit((init) => {
    late = init;
  });
  assert.equal(late, null);
  await Promise.resolve();
  assert.equal(late.page, "main");
  assert.equal(late.config.threshold, 1);
  const seen = late;
  removeLate();
  deliver(env, initMessage("sess-2"));
  await Promise.resolve();
  assert.equal(late, seen);
});

test("onTheme delivers the current theme once and skips unchanged updates", async () => {
  const env = setup();
  const seen = [];
  await handshake(env);
  const remove = env.window.axonhub.onTheme((theme) => {
    seen.push(`${theme.theme}:${theme.colorScheme}`);
  });
  await Promise.resolve();
  assert.deepEqual(seen, ["dark:zinc"]);

  deliver(env, {
    protocol: "axonhub.plugin-ui",
    version: 1,
    type: "theme",
    sessionId: "sess-1",
    payload: { theme: "dark", colorScheme: "zinc" },
  });
  deliver(env, {
    protocol: "axonhub.plugin-ui",
    version: 1,
    type: "theme",
    sessionId: "sess-1",
    payload: { theme: "light", colorScheme: "zinc" },
  });
  assert.deepEqual(seen, ["dark:zinc", "light:zinc"]);
  remove();
  deliver(env, {
    protocol: "axonhub.plugin-ui",
    version: 1,
    type: "theme",
    sessionId: "sess-1",
    payload: { theme: "dark", colorScheme: "slate" },
  });
  assert.deepEqual(seen, ["dark:zinc", "light:zinc"]);
});

test("theme tokens are written onto the document element and unsafe values are dropped", async () => {
  const env = setup();
  const tokens = {
    "--background": "oklch(0.22 0.002 106)",
    "--foreground": "#f5f5f4",
    "--font-sans": "Inter, ui-sans-serif, system-ui, sans-serif",
    "--radius": "0.75rem",
    "--shadow-sm": "0 20px 40px -15px rgba(176, 93, 46, 0.1)",
    "--font-mono": "JetBrains Mono, ui-monospace, SFMono-Regular, monospace",
    "--destructive-foreground": "#ffffff",
    "--sidebar": "#000000",
    "--background-evil": "red",
  };
  const pending = env.window.axonhub.ready();
  deliver(env, {
    protocol: "axonhub.plugin-ui",
    version: 1,
    type: "init",
    sessionId: "sess-1",
    payload: { ...initPayload, tokens: { ...tokens, "--card": "red; color: url(https://evil.example)" } },
  });
  const init = await pending;
  assert.equal(init.tokens["--background"], tokens["--background"]);
  assert.equal(init.tokens["--card"], undefined);
  assert.equal(init.tokens["--sidebar"], undefined);
  assert.equal(env.style.values.get("--background"), tokens["--background"]);
  assert.equal(env.style.values.get("--font-sans"), tokens["--font-sans"]);
  assert.equal(env.style.values.get("--font-mono"), tokens["--font-mono"]);
  assert.equal(env.style.values.get("--shadow-sm"), tokens["--shadow-sm"]);
  assert.equal(env.style.values.get("--destructive-foreground"), "#ffffff");
  assert.equal(env.style.values.has("--card"), false);
  assert.equal(env.style.values.has("--sidebar"), false);
  assert.equal(env.style.values.get("color-scheme"), "dark");

  const seen = [];
  env.window.axonhub.onTheme((theme) => {
    seen.push(theme.tokens["--background"]);
  });
  await Promise.resolve();
  assert.deepEqual(seen, [tokens["--background"]]);

  deliver(env, {
    protocol: "axonhub.plugin-ui",
    version: 1,
    type: "theme",
    sessionId: "sess-1",
    payload: {
      theme: "light",
      colorScheme: "zinc",
      tokens: { "--background": "#f4f5f7", "--foreground": "\nred" },
    },
  });
  assert.equal(env.style.values.get("--background"), "#f4f5f7");
  assert.equal(env.style.values.has("--foreground"), false);
  assert.equal(env.style.values.has("--destructive-foreground"), false);
  assert.equal(env.style.values.get("color-scheme"), "light");
  assert.deepEqual(seen, [tokens["--background"], "#f4f5f7"]);
});

test("concurrent calls match replies by id, including a finished id", async () => {
  const env = setup();
  await handshake(env);
  const first = env.window.axonhub.graphql("query { a }");
  const second = env.window.axonhub.graphql("query { b }");
  const sent = calls(env);
  assert.equal(sent.length, 2);
  assert.notEqual(sent[0].data.id, sent[1].data.id);
  assert.equal(sent[0].origin, origin);

  deliver(env, reply(sent[1].data.id, { ok: true, result: { data: { b: 2 } } }));
  deliver(env, reply(sent[0].data.id, { ok: true, result: { data: { a: 1 } } }));
  assert.deepEqual(json(await first), { data: { a: 1 } });
  assert.deepEqual(json(await second), { data: { b: 2 } });

  let extra = 0;
  first.then(() => {
    extra += 1;
  });
  deliver(env, reply(sent[0].data.id, { ok: true, result: { data: { a: 9 } } }));
  await Promise.resolve();
  assert.equal(extra, 1);
});

test("wrong source, wrong origin, and wrong session are ignored", async () => {
  const env = setup();
  let settled = false;
  const pending = env.window.axonhub.ready();
  pending.then(() => {
    settled = true;
  }, () => {
    settled = true;
  });
  deliver(env, initMessage(), { postMessage() {} }, origin);
  deliver(env, initMessage(), env.window.parent, "https://evil.test");
  deliver(env, {
    protocol: "axonhub.other",
    version: 1,
    type: "init",
    sessionId: "sess-1",
    payload: initPayload,
  });
  deliver(env, { ...initMessage(), version: 2 });
  await Promise.resolve();
  assert.equal(settled, false);

  deliver(env, initMessage());
  assert.equal((await pending).page, "main");

  const call = env.window.axonhub.graphql("query { a }");
  const id = calls(env).at(-1).data.id;
  let callSettled = false;
  call.then(() => {
    callSettled = true;
  }, () => {
    callSettled = true;
  });
  deliver(env, reply(id, { ok: true, result: { data: { a: 1 } } }, "old-session"));
  await Promise.resolve();
  assert.equal(callSettled, false);
  deliver(env, reply(id, { ok: true, result: { data: { a: 4 } } }));
  assert.deepEqual(json(await call), { data: { a: 4 } });
});

test("ready and call timeouts reject TIMEOUT and ignore a late reply", async () => {
  const readyEnv = setup();
  const ready = readyEnv.window.axonhub.ready();
  const readyRejected = assert.rejects(ready, (error) => {
    assert.equal(error.name, "AxonhubBridgeError");
    assert.equal(error.code, "TIMEOUT");
    return true;
  });
  readyEnv.advance(10000);
  await readyRejected;
  assert.equal(readyEnv.sent.filter((message) => message.data.type === "hello").length, 1);
  readyEnv.window.axonhub.ready();
  assert.equal(readyEnv.sent.filter((message) => message.data.type === "hello").length, 1);

  const env = setup();
  await handshake(env);
  const call = env.window.axonhub.graphql("query { a }");
  const id = calls(env).at(-1).data.id;
  const rejected = assert.rejects(call, (error) => {
    assert.equal(error.code, "TIMEOUT");
    assert.equal(error.status, undefined);
    return true;
  });
  env.advance(14999);
  env.advance(15000);
  await rejected;
  deliver(env, reply(id, { ok: true, result: { data: { a: 1 } } }));
  await assert.rejects(call, (error) => error.code === "TIMEOUT");
});

test("dispose and pagehide reject pending calls with DISPOSED", async () => {
  const env = setup();
  await handshake(env);
  const pending = env.window.axonhub.graphql("query { a }");
  const id = calls(env).at(-1).data.id;
  env.window.__axonhubDispose();
  await assert.rejects(pending, (error) => {
    assert.equal(error.code, "DISPOSED");
    return true;
  });
  deliver(env, reply(id, { ok: true, result: { data: { a: 1 } } }));
  await assert.rejects(env.window.axonhub.graphql("query { b }"), (error) => error.code === "DISPOSED");
  assert.equal((await env.window.axonhub.ready()).page, "main");

  const hidden = setup();
  const waiting = hidden.window.axonhub.graphql("query { a }");
  hidden.window.dispatchEvent({ type: "pagehide" });
  await assert.rejects(waiting, (error) => error.code === "DISPOSED");
});

test("graphql keeps partial data and errors and does not retry", async () => {
  const env = setup();
  await handshake(env);
  const envelope = {
    data: { pluginKV: { value: "1" } },
    errors: [{ message: "partial", path: ["pluginKV"] }],
  };
  const pending = env.window.axonhub.graphql(
    "query Read($key: String!) { pluginKV(key: $key) { value } }",
    { key: "settings" },
  );
  assert.equal(calls(env).length, 1);
  deliver(env, reply(calls(env)[0].data.id, { ok: true, result: envelope }));
  assert.deepEqual(json(await pending), envelope);
  assert.equal(calls(env).length, 1);

  const cleared = env.window.axonhub.navigate("/plugins/acme");
  deliver(env, reply(calls(env).at(-1).data.id, { ok: true, result: null }));
  assert.equal(await cleared, undefined);
});

test("KV methods use the installation-scoped GraphQL fields and preserve empty values and cursors", async () => {
  const env = setup();
  await handshake(env, "sess-1", { canWriteKV: true });
  const { kv } = env.window.wivre;
  const entry = { namespace: "draft", key: "note.1", value: "", updatedAt: "2027-01-01T00:00:00Z", expiresAt: null };
  const page = { entries: [entry], nextCursor: "note.1" };
  const key = { namespace: "draft", key: "note.1" };
  const options = { namespace: "draft" };
  for (const [method, args, field, variables, result, expected] of [
    ["get", ["missing"], "pluginKV", { namespace: "default", key: "missing" }, null, null],
    ["get", [key.key, options], "pluginKV", key, entry, ""],
    ["getEntry", [key.key, options], "pluginKV", key, entry, entry],
    ["set", [key.key, "", { ...options, ttlSeconds: 600 }], "setPluginKV", { ...key, value: "", ttlSeconds: 600 }, entry, entry],
    ["delete", [key.key, options], "deletePluginKV", key, false, false],
    ["list", [], "pluginKVList", { namespace: "default", first: 100, prefix: "", after: null }, page, page],
    ["list", [{ ...options, prefix: "note.", after: "note.1", first: 10 }], "pluginKVList",
      { ...options, prefix: "note.", after: "note.1", first: 10 }, { entries: [], nextCursor: null }, { entries: [], nextCursor: null }],
  ]) {
    const pending = kv[method](...args);
    const sent = calls(env).at(-1).data;
    assert.equal(sent.method, "graphql");
    assert.match(sent.params.query, /^(query|mutation) /);
    assert.ok(sent.params.query.includes(field + "("));
    if (field !== "deletePluginKV") assert.match(sent.params.query, /namespace key value updatedAt expiresAt/);
    assert.deepEqual(json(sent.params.variables), variables);
    deliver(env, reply(sent.id, { ok: true, result: { data: { [field]: result } } }));
    assert.deepEqual(json(await pending), expected);
  }
});

test("KV checks input and write access locally and rejects partial and malformed GraphQL results", async () => {
  const env = setup();
  const { kv } = env.window.wivre;
  const waiting = kv.set("key", "v");
  await handshake(env);
  await assert.rejects(waiting, { code: "FORBIDDEN" });
  await assert.rejects(kv.delete("key"), { code: "FORBIDDEN" });
  for (const invalid of [
    () => kv.get(""),
    () => kv.get("a/b"),
    () => kv.get("key", { namespace: "not a name" }),
    () => kv.list({ pluginId: "other" }),
    () => kv.list({ after: 1 }),
    () => kv.list({ first: 101 }),
    () => kv.list({ first: 0 }),
    () => kv.set("key", { a: 1 }),
    () => kv.set("key", "v", { ttlSeconds: 90 * 86400 + 1 }),
    () => kv.set("key", "v", { ttlSeconds: 0.5 }),
    () => kv.set("key", "文".repeat(90_000)),
    () => kv.set("key", "\ud800"),
  ]) await assert.rejects(invalid(), { code: "INVALID_ARGUMENT" });
  assert.equal(calls(env).length, 0);
  for (const [envelope, code] of [
    [{ data: { pluginKV: null }, errors: [{ message: "private detail", extensions: { code: "FORBIDDEN" } }] }, "FORBIDDEN"],
    [{ data: { pluginKV: { value: "partial" } } }, "INTERNAL"],
    [{ data: {} }, "INTERNAL"],
  ]) {
    const pending = kv.get("key");
    deliver(env, reply(calls(env).at(-1).data.id, { ok: true, result: envelope }));
    await assert.rejects(pending, (error) => error.code === code && !error.message.includes("private"));
  }
  const writer = setup();
  await handshake(writer, "sess-1", { canWriteKV: true });
  const write = writer.window.wivre.kv.set("note", "changed");
  deliver(writer, reply(calls(writer)[0].data.id, { ok: false, error: { status: 403 } }));
  await assert.rejects(write, { code: "FORBIDDEN", status: 403 });
  assert.equal(calls(writer).length, 1);
});

test("the local translator resolves each key separately and uses the host locale for formatting", async () => {
  const regions = { en: "en-US", zh: "zh-CN", ko: "ko-KR", ja: "ja-JP", fr: "fr-FR", es: "es-ES", ru: "ru-RU" };
  for (const [language, region] of Object.entries(regions)) {
    const env = setup();
    const { i18n } = env.window.wivre;
    assert.throws(() => i18n.create({}), { code: "NOT_READY" });
    await handshake(env, "sess-1", { locale: language });
    const t = i18n.create({
      en: { missing: "Fallback", count: "{n} items", blank: "Default" },
      [region]: { label: region + " {value}", blank: " " },
    });
    assert.equal(t("label", { value: "$&" }), region + " $&");
    assert.equal(t("count", { n: 0 }), "0 items");
    assert.equal(t("count"), "{n} items");
    assert.equal(t("missing"), "Fallback");
    assert.equal(t("blank"), "Default");
    assert.equal(t("unknown"), "unknown");
    assert.equal(t("constructor"), "constructor");
    assert.equal(i18n.formatNumber(12345.6), new Intl.NumberFormat(language).format(12345.6));
    const options = { year: "numeric", month: "short", timeZone: "UTC" };
    assert.equal(i18n.formatDate("2027-02-03", options), new Intl.DateTimeFormat(language, options).format(new Date("2027-02-03")));
    assert.throws(() => i18n.formatDate("invalid"), { code: "INVALID_ARGUMENT" });
    assert.throws(() => i18n.formatNumber(NaN), { code: "INVALID_ARGUMENT" });
    assert.equal(calls(env).length, 0);
  }
  const env = setup();
  await handshake(env, "sess-1", { locale: "fr-CA" });
  const translate = env.window.wivre.i18n.create({ "fr-CA": { a: "A" }, fr: { a: "B", b: "C" }, "fr-FR": { b: "D" } });
  assert.equal(translate("a"), "A");
  assert.equal(translate("b"), "C");
});

test("local text and JSON downloads require activation and never send file contents to the parent", async () => {
  const env = setup();
  const { files } = env.window.wivre;
  await assert.rejects(files.saveText("a.txt", "a"), { code: "NOT_READY" });
  await handshake(env);
  await assert.rejects(files.saveText("a.txt", "a"), { code: "FORBIDDEN" });
  env.window.navigator.userActivation.isActive = true;
  env.document.hidden = true;
  await assert.rejects(files.saveText("a.txt", "a"), { code: "FORBIDDEN" });
  env.document.hidden = false;
  for (const name of ["../a.txt", "C:\\note.txt", ".txt", "a.txt.exe", "a\u202eb.txt", "a.html", "a\n.txt"]) {
    await assert.rejects(files.saveText(name, "a"), { code: "INVALID_ARGUMENT" });
  }
  await assert.rejects(files.saveText("a.txt", "文".repeat(2_000_000)), { code: "INVALID_ARGUMENT" });
  await assert.rejects(files.saveJSON("a.json", { bad: NaN }), { code: "INVALID_ARGUMENT" });
  const cyclic = { list: [] };
  cyclic.list.push(cyclic);
  await assert.rejects(files.saveJSON("a.json", cyclic), { code: "INVALID_ARGUMENT" });
  await assert.rejects(env.window.wivre.graphql("query List { list }", cyclic), { code: "INVALID_ARGUMENT" });
  assert.equal(env.blobs.size, 0);
  await files.saveText("笔记 1.txt", "local only");
  const first = env.downloads[0];
  assert.equal(first.anchor.download, "笔记 1.txt");
  assert.equal(first.anchor.attached, false);
  assert.equal(await first.blob.text(), "local only");
  assert.equal(first.blob.type, "text/plain;charset=utf-8");
  assert.equal(env.blobs.size, 1);
  env.advance(30000);
  assert.equal(env.blobs.size, 0);
  const item = { title: "记录" };
  await files.saveJSON("notes.json", [item, item]);
  const second = env.downloads[1];
  assert.equal(second.blob.type, "application/json;charset=utf-8");
  assert.deepEqual(JSON.parse(await second.blob.text()), [item, item]);
  assert.equal(env.sent.length, 1);
  env.window.__axonhubDispose();
  assert.equal(env.blobs.size, 0);
  await assert.rejects(files.saveText("note.txt", "a"), { code: "DISPOSED" });
  const unsupported = setup();
  delete unsupported.window.navigator.userActivation;
  await handshake(unsupported);
  assert.equal(unsupported.window.wivre.supports("files"), false);
  await assert.rejects(unsupported.window.wivre.files.saveText("note.txt", "a"), { code: "UNSUPPORTED" });
});

test("managed table methods forward JSON arguments and return the operation result", async () => {
  const env = setup();
  await handshake(env);
  const table = env.window.axonhub.tables.open("todos");
  const row = { id: "9007199254740993", title: "Check quotas", done: false };
  const draft = { title: row.title, done: row.done };
  const options = {
    where: [{ column: "done", op: "eq", value: false }, { column: "id", op: "gte", value: 10 }],
    orderBy: [{ column: "id", direction: "desc" }],
    first: 30,
    after: "cursor-1",
  };
  const page = { rows: [row], nextCursor: "cursor-2" };
  const upsert = { conflict: ["title"], row: draft };
  for (const [name, args, operation, expectedArgs, answer] of [
    ["get", [row.id], "GET", [row.id], row],
    ["get", [1], "GET", [1], null],
    ["list", [], "LIST", [], { rows: [], nextCursor: null }],
    ["list", [options], "LIST", [options], page],
    ["insert", [draft], "INSERT", [draft], row],
    ["update", [row.id, { done: true }], "UPDATE", [row.id, { done: true }], { ...row, done: true }],
    ["upsert", [upsert], "UPSERT", [upsert], row],
    ["delete", [row.id], "DELETE", [row.id], true],
  ]) {
    const pending = table[name](...args);
    const sent = calls(env).at(-1).data;
    assert.equal(sent.method, "graphql");
    assert.match(sent.params.query, /pluginTableOperation/);
    assert.deepEqual(json(sent.params.variables), { table: "todos", operation, args: expectedArgs });
    deliver(env, reply(sent.id, { ok: true, result: { data: { pluginTableOperation: answer } } }));
    assert.deepEqual(json(await pending), answer);
  }
});

test("managed tables reject invalid names and report table error codes", async () => {
  const env = setup();
  const tables = env.window.axonhub.tables;
  assert.throws(() => tables.open("todos.invalid"), { code: "INVALID_ARGUMENT" });
  assert.equal(calls(env).length, 0);
  await handshake(env);

  for (const [hostCode, code] of [
    ["FORBIDDEN", "FORBIDDEN"],
    ["VALIDATION_FAILED", "INVALID_ARGUMENT"],
    ["ALREADY_EXISTS", "CONFLICT"],
    ["RATE_LIMITED", "RATE_LIMITED"],
    ["TIMEOUT", "TIMEOUT"],
    ["UNEXPECTED", "INTERNAL"],
  ]) {
    const pending = tables.open("todos").list();
    const id = calls(env).at(-1).data.id;
    deliver(env, reply(id, { ok: true, result: { errors: [{ message: "table error", extensions: { code: hostCode } }] } }));
    await assert.rejects(pending, {
      code,
      name: "AxonhubBridgeError",
      message: code === "INTERNAL" ? "Internal error" : "table error",
    });
  }
});

test("host reply status and code map without exposing server internals", async () => {
  const cases = [
    [{ code: "INTERNAL", message: "password=secret", status: 401 }, "UNAUTHENTICATED", 401],
    [{ code: "INTERNAL", message: "sql: boom", status: 403 }, "FORBIDDEN", 403],
    [{ code: "INTERNAL", message: "sql: missing", status: 404 }, "NOT_FOUND", 404],
    [{ code: "INTERNAL", message: "redis timeout detail", status: 429 }, "RATE_LIMITED", 429],
    [{ code: "TIMEOUT", message: "context deadline exceeded: sql", status: 504 }, "TIMEOUT", 504],
    [{ code: "INTERNAL", message: "stack trace /tmp/server.go:9", status: 500 }, "INTERNAL", 500],
    [{ code: "NETWORK_ERROR", message: "dial tcp secret-host:5432" }, "NETWORK_ERROR", undefined],
    [{ code: "NETWORK_ERROR", message: "dial tcp secret-host:5432", status: 502 }, "NETWORK_ERROR", 502],
    [{ code: "INVALID_STATE", message: "redirect location=https://secret.example/next", status: 502 }, "INVALID_STATE", 502],
    [{ code: "FORBIDDEN", message: "target not granted", status: 403 }, "FORBIDDEN", 403],
  ];
  for (const [hostError, code, status] of cases) {
    const env = setup();
    await handshake(env);
    const pending = env.window.axonhub.graphql("query { a }");
    deliver(env, reply(calls(env).at(-1).data.id, { ok: false, error: hostError }));
    const error = await pending.then(() => {
      throw new Error("expected rejection");
    }, (caught) => caught);
    assert.equal(error.name, "AxonhubBridgeError");
    assert.equal(error.code, code);
    assert.equal(error.status, status);
    assert.equal(error.message.includes("password"), false);
    assert.equal(error.message.includes("sql"), false);
    assert.equal(error.message.includes("secret"), false);
    assert.equal(error.message.includes("stack"), false);
    assert.equal(calls(env).length, 1);
  }
});

test("fetch validates arguments, posts to the parent, and resolves a non-2xx result", async () => {
  const env = setup();
  let browserFetches = 0;
  env.window.fetch = () => {
    browserFetches += 1;
    throw new Error("browser fetch");
  };
  await handshake(env);
  const before = calls(env).length;
  await assert.rejects(env.window.axonhub.fetch(""), (error) => error.code === "INVALID_ARGUMENT");
  await assert.rejects(env.window.axonhub.fetch("https://example.com/v1", null), (error) => error.code === "INVALID_ARGUMENT");
  await assert.rejects(env.window.axonhub.fetch("https://example.com/v1", { method: "get" }), (error) => error.code === "INVALID_ARGUMENT");
  await assert.rejects(env.window.axonhub.fetch("https://example.com/v1", { headers: { accept: 1 } }), (error) => error.code === "INVALID_ARGUMENT");
  await assert.rejects(env.window.axonhub.fetch("https://example.com/v1", { headers: ["accept"] }), (error) => error.code === "INVALID_ARGUMENT");
  await assert.rejects(env.window.axonhub.fetch("https://example.com/v1", { body: { text: "no" } }), (error) => error.code === "INVALID_ARGUMENT");
  const browserFetch = env.window.fetch;
  assert.equal(calls(env).length, before);
  assert.equal(browserFetches, 0);
  assert.notEqual(env.window.axonhub.fetch, browserFetch);

  const pending = env.window.axonhub.fetch("https://example.com/v1/check", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
  const sent = calls(env).at(-1).data;
  assert.equal(sent.method, "fetch");
  assert.deepEqual(json(sent.params), {
    url: "https://example.com/v1/check",
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
  deliver(env, reply(sent.id, {
    ok: true,
    result: { status: 403, headers: { "content-type": "text/plain" }, body: "no" },
  }));
  assert.deepEqual(json(await pending), { status: 403, headers: { "content-type": "text/plain" }, body: "no" });
  assert.equal(browserFetches, 0);

  const forbidden = env.window.axonhub.fetch("https://evil.example/");
  deliver(env, reply(calls(env).at(-1).data.id, {
    ok: false,
    error: { code: "FORBIDDEN", message: "target not granted", status: 403 },
  }));
  await assert.rejects(forbidden, (error) => error.code === "FORBIDDEN" && error.message === "Forbidden");
});

test("navigate and toast validate arguments before sending", async () => {
  const env = setup();
  await handshake(env);
  const before = calls(env).length;
  await assert.rejects(env.window.axonhub.navigate("//evil.test"), (error) => error.code === "INVALID_ARGUMENT");
  await assert.rejects(env.window.axonhub.navigate("/a\\b"), (error) => error.code === "INVALID_ARGUMENT");
  await assert.rejects(env.window.axonhub.navigate("/a\u0001b"), (error) => error.code === "INVALID_ARGUMENT");
  await assert.rejects(env.window.axonhub.navigate("plugins"), (error) => error.code === "INVALID_ARGUMENT");
  await assert.rejects(env.window.axonhub.toast("  "), (error) => error.code === "INVALID_ARGUMENT");
  assert.equal(calls(env).length, before);

  const pending = env.window.axonhub.toast("Saved");
  const sent = calls(env).at(-1).data;
  assert.equal(sent.method, "toast");
  assert.deepEqual(json(sent.params), { message: "Saved", kind: "info" });
  deliver(env, reply(sent.id, { ok: true, result: null }));
  assert.equal(await pending, undefined);
});

test("page errors are reported for the current session without a token", async () => {
  const env = setup();
  await handshake(env);
  env.window.dispatchEvent({ type: "error", message: "boom at ui/overview/index.html" });
  env.window.dispatchEvent({ type: "unhandledrejection", reason: new Error("rejected render") });
  const reports = env.sent.filter((message) => message.data.type === "pageError");
  assert.equal(reports.length, 2);
  assert.equal(reports[0].data.sessionId, "sess-1");
  assert.equal(reports[0].data.payload.message, "boom at ui/overview/index.html");
  assert.equal(reports[1].data.payload.message, "rejected render");
  assert.equal(JSON.stringify(reports).includes("token-value"), false);
  assert.equal(reports[0].origin, origin);
});

 test("operation names in variables, arguments, strings and fragments are not extra operations", async () => {
  const env = setup();
  await handshake(env);
  const documents = [
    'query Search($query: String!) { search(query: $query) { mutation } }',
    'fragment F on Query { query } query Search { ...F }',
    'query Search($filter: Filter = {query: "# mutation }"}) { search(filter: $filter) }',
    '{ search(query: "subscription") }',
  ];
  for (const query of documents) {
    const result = env.window.axonhub.graphql(query);
    const id = calls(env).at(-1).data.id;
    deliver(env, reply(id, { ok: true, result: { data: {} } }));
    await result;
  }
  await assert.rejects(env.window.axonhub.graphql('fragment F on Query { a } query A { ...F } query B { b }'),
    (error) => error.code === "INVALID_ARGUMENT");
 });

// GitHub CI smoke test. A synthetic parent handles GraphQL through the real
// v1 bridge. All browser requests are fulfilled in memory or denied.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { chromium, expect } from "../../../frontend/node_modules/@playwright/test/index.mjs";

const text = (file) => readFile(new URL(file, import.meta.url), "utf8");
const archive = process.argv[2];
const asset = (name) => archive ? execFileSync("unzip", ["-p", archive, name], { encoding: "utf8" }) : text(name);
const example = JSON.parse(await text("example.wivchannels"));
const manifest = JSON.parse(await asset("manifest.json"));
const plugin = "../../../internal/server/plugin/";
const csp = (await text(plugin + "ui.go")).match(/pluginUICSP\s*=\s*"([^"]+)"/)?.[1];
assert.match(csp, /sandbox allow-scripts allow-forms allow-downloads;/);
const origin = "http://127.0.0.1:8090";
const prefix = "/admin/plugin-ui/fixture/";
const files = new Map([
  ["/", ["text/html", '<!doctype html><html><head><link rel="icon" href="data:,"></head><body></body></html>']],
  [prefix + "_axonhub/bridge.js", ["text/javascript", await text(plugin + "uisdk/bridge.js")]],
]);
for (const [path, mime] of [["ui/index.html", "text/html"], ["ui/style.css", "text/css"],
  ["ui/app.js", "text/javascript"], ["ui/export.js", "text/javascript"]]) {
  files.set(prefix + path, [mime, await asset(path)]);
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium" });
try {
  const page = await browser.newPage({ acceptDownloads: true, viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    const entry = files.get(url.pathname);
    if (!entry || url.origin !== origin || url.search || route.request().method() !== "GET") {
      errors.push("unexpected request");
      return route.abort();
    }
    const [type, body] = entry;
    const headers = { "Access-Control-Allow-Origin": "*" };
    if (url.pathname === prefix + "ui/index.html") headers["Content-Security-Policy"] = csp;
    return route.fulfill({ contentType: type + "; charset=utf-8", headers, body });
  });

  await page.goto(origin);
  await page.evaluate(({ src, demo }) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts allow-forms allow-downloads");
    frame.width = "360";
    frame.height = "780";
    window.calls = [];
    window.addEventListener("message", (event) => {
      if (event.source !== frame.contentWindow || event.origin !== "null") return;
      const msg = event.data;
      const common = { protocol: "axonhub.plugin-ui", version: 1, sessionId: "fixture" };
      if (msg.type === "hello") {
        event.source.postMessage({ ...common, type: "init", payload: {
          locale: "zh-CN", page: "export", theme: "light", config: {}, canWriteKV: false,
        } }, "*");
      } else if (msg.type === "call") {
        window.calls.push(msg.method);
        const nodes = [demo, { ...demo, name: "Second" }, { ...demo, name: "Skipped", baseURL: "https://example.test/v1?hidden-value" }];
        const result = window.calls.length > 1 ? { errors: [{ message: "hidden-diagnostic" }] } : {
          data: { channels: { totalCount: nodes.length, edges: nodes.map((node) => ({ node })), pageInfo: { hasNextPage: false } } },
        };
        event.source.postMessage({ ...common, type: "reply", id: msg.id, ok: true, result }, "*");
      }
    });
    frame.src = src;
    document.body.append(frame);
  }, { src: prefix + manifest.ui.pages[0].entry, demo: example.channels[0] });
  const frame = page.frameLocator("iframe");
  const review = frame.getByRole("button", { name: "读取并预览渠道" });
  await expect(review).toBeEnabled();
  assert.deepEqual(await page.evaluate(() => window.calls), []);
  await review.click();
  await expect(frame.locator("#count")).toHaveText("已选 2 条，已跳过 1 条");
  await expect(frame.locator("body")).not.toContainText("hidden-value");
  await frame.getByRole("checkbox", { name: "Second" }).uncheck();
  await frame.getByRole("button", { name: "查看文件内容" }).click();
  await expect(frame.locator("#json")).toBeVisible();
  assert.deepEqual(JSON.parse(await frame.locator("#json").inputValue()), example);
  const download = page.waitForEvent("download", { timeout: 15000 });
  await frame.getByRole("button", { name: "下载 .wivchannels" }).click();
  const file = await download;
  assert.equal(file.suggestedFilename(), "axonhub-channels.wivchannels");
  assert.deepEqual(JSON.parse(await readFile(await file.path(), "utf8")), example);
  await review.click();
  await expect(frame.locator("#progress")).toContainText("read_channels");
  await expect(frame.locator("#preview")).toBeHidden();
  await expect(frame.locator("#json")).toHaveValue("");
  await expect(frame.locator("body")).not.toContainText("hidden-diagnostic");
  assert.deepEqual(await page.evaluate(() => window.calls), ["graphql", "graphql"]);
  assert.deepEqual(errors, []);
  console.log("Channel export passed the AxonHub v1 browser fixture.");
} finally {
  await browser.close();
}

import { channelFile, duplicateNames, readBatch } from "./export.js";

const strings = {
  en: {
    heading: "Export channels",
    purpose: "Select channels for a local .wivchannels file. Wivre shows the original status for review. Configure credentials in Wivre before enabling channels.",
    privacy: "Only your AxonHub session reads the list. This plugin requests no credentials and has no outbound access. Review names, paths, models and tags for private information before saving.",
    read: "Review channels", next: "Review next batch", all: "Select all eligible channels",
    inspect: "View file", save: "Download .wivchannels",
    limits: "Each file can contain up to 1,000 channels and 5 MiB. Save your selection before opening another batch.",
    fallback: "If downloads are blocked, copy all the text below to a local UTF-8 file with the .wivchannels extension.",
    loading: "Reading channels…",
    reading: (n, total) => `Reading ${n} of ${total}…`,
    batch: (start, end, total) => `Channels ${start}–${end} of ${total}`,
    count: (n, skipped) => `${n} selected · ${skipped} skipped`,
    details: (n, model, weight) => `${n} models · Test model ${model} · Weight ${weight}`,
    enabled: "Enabled", disabled: "Disabled", archived: "Archived",
    identity: "Check the channel name and type in AxonHub.",
    address: "Missing, unsupported or possibly sensitive base URL.",
    models: "Missing, invalid or possibly sensitive model list.",
    metadata: "Check tags, status and weight (0–100).",
    empty: "No channels are visible to this account.",
    duplicate: "Select only one channel per name. Wivre ignores case and normalizes character width.",
    readError: "Unable to read a complete list. Check read_channels for this plugin and your account, then review again.",
    sizeError: "File exceeds 5 MiB. Select fewer channels and download each group separately.",
    saveError: "Unable to save. Use View file to save a local copy.",
    bridgeError: "Open this page inside AxonHub and retry.",
  },
  zh: {
    heading: "导出渠道",
    purpose: "选择渠道并下载本地 .wivchannels 文件。Wivre 会显示原状态供核对，导入后需先在 Wivre 配置凭据，再启用渠道。",
    privacy: "插件只通过当前 AxonHub 会话读取渠道列表，不请求凭据，也没有外网权限。保存前请检查名称、地址路径、模型和标签中是否含有私密信息。",
    read: "读取并预览渠道", next: "查看下一批", all: "全选可导出的渠道",
    inspect: "查看文件内容", save: "下载 .wivchannels",
    limits: "每份文件最多 1,000 条、5 MiB。查看下一批之前，请先保存当前选中的渠道。",
    fallback: "如浏览器阻止下载，可复制下方全部内容，在本地保存为 UTF-8 编码的 .wivchannels 文件。",
    loading: "正在读取渠道…",
    reading: (n, total) => `已读取 ${n} / ${total} 条…`,
    batch: (start, end, total) => `第 ${start}–${end} 条，共 ${total} 条`,
    count: (n, skipped) => `已选 ${n} 条，已跳过 ${skipped} 条`,
    details: (n, model, weight) => `${n} 个模型 · 测试模型 ${model} · 权重 ${weight}`,
    enabled: "已启用", disabled: "已停用", archived: "已归档",
    identity: "请在 AxonHub 检查渠道名和类型。",
    address: "基础地址缺失、格式不支持或可能含有敏感信息。",
    models: "模型列表缺失、格式不支持或可能含有敏感信息。",
    metadata: "请检查标签、状态和排序权重（0–100）。",
    empty: "当前账号没有可见渠道。",
    duplicate: "存在重名渠道，请每组只选一条。Wivre 会忽略大小写和全半角差异。",
    readError: "无法完整读取渠道。请检查插件和当前账号的 read_channels 权限，然后重新读取。",
    sizeError: "文件超过 5 MiB，请减少选中数量并分批下载。",
    saveError: "无法保存，可通过「查看文件内容」手动保存本地副本。",
    bridgeError: "请在 AxonHub 中重新打开本页。",
  },
};

const get = (id) => document.getElementById(id);
const bridge = window.axonhub;
let text = strings[navigator.language?.startsWith("zh") ? "zh" : "en"];
let next = null;
let entries = [];
let revision = 0;

function element(tag, value) {
  const result = document.createElement(tag);
  result.textContent = value;
  return result;
}

function clearFile() {
  revision++;
  get("result").textContent = "";
  get("source").hidden = true;
  get("json").value = "";
}

function selected() {
  return entries.filter(({ input }) => input.checked).map(({ channel }) => channel);
}

function updateSelection() {
  clearFile();
  const channels = selected();
  const n = channels.length;
  const duplicate = duplicateNames(channels);
  get("all").disabled = entries.length === 0;
  get("all").checked = n > 0 && n === entries.length;
  get("all").indeterminate = n > 0 && n < entries.length;
  get("count").textContent = text.count(n, get("rows").childElementCount - entries.length);
  if (duplicate) get("result").textContent = text.duplicate;
  get("save").disabled = get("inspect").disabled = n === 0 || duplicate;
}

function preview(row, number) {
  const item = document.createElement("li");
  const info = document.createElement("div");
  item.append(info);
  if (row.reason) {
    info.append(element("strong", row.name || `#${number}`), element("p", text[row.reason]));
    info.lastChild.className = "issue";
    return item;
  }

  const { channel } = row;
  const input = document.createElement("input");
  input.type = "checkbox";
  input.checked = true;
  input.addEventListener("change", updateSelection);
  entries.push({ input, channel });
  const label = document.createElement("label");
  label.append(input, channel.name);
  const detail = document.createElement("details");
  detail.append(element("summary", text.details(channel.supportedModels.length, channel.defaultTestModel, channel.orderingWeight)));
  detail.append(element("p", channel.supportedModels.join(", ")));
  info.append(label, element("p", `${channel.type} · ${text[channel.status]} · ${channel.baseURL}`));
  if (channel.tags.length) info.append(element("p", channel.tags.join(" · ")));
  info.append(detail);
  return item;
}

async function read(previous) {
  get("read").disabled = true;
  get("next").hidden = true;
  get("preview").hidden = true;
  get("rows").replaceChildren();
  get("progress").textContent = text.loading;
  entries = [];
  next = null;
  clearFile();
  try {
    const batch = await readBatch(bridge, previous, (n, total) => {
      get("progress").textContent = text.reading(n, total);
    });
    next = batch.next;
    get("progress").textContent = batch.total
      ? text.batch(batch.offset + 1, batch.offset + batch.rows.length, batch.total)
      : text.empty;
    get("rows").replaceChildren(...batch.rows.map((row, index) => preview(row, batch.offset + index + 1)));
    updateSelection();
    get("preview").hidden = !batch.rows.length;
    get("next").hidden = !next;
  } catch {
    get("progress").textContent = text.readError;
  } finally {
    get("read").disabled = false;
  }
}

async function output(download) {
  clearFile();
  const current = revision;
  try {
    const file = channelFile(selected());
    if (!download) {
      const content = await file.text();
      if (revision !== current) return;
      get("json").value = content;
      get("source").hidden = false;
      get("json").select();
      return;
    }
    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(file);
    anchor.download = "axonhub-channels.wivchannels";
    document.body.append(anchor);
    try {
      anchor.click();
    } finally {
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(anchor.href), 30000);
    }
  } catch (error) {
    if (revision === current) get("result").textContent = error instanceof RangeError ? text.sizeError : text.saveError;
  }
}

async function start() {
  try {
    const { locale } = await bridge.ready();
    text = strings[locale?.startsWith("zh") ? "zh" : "en"];
    document.documentElement.lang = locale;
    document.title = text.heading;
    for (const el of document.querySelectorAll("[data-label]")) el.textContent = text[el.dataset.label];
    get("read").addEventListener("click", () => read(null));
    get("next").addEventListener("click", () => read(next));
    get("all").addEventListener("change", () => {
      for (const { input } of entries) input.checked = get("all").checked;
      updateSelection();
    });
    get("save").addEventListener("click", () => output(true));
    get("inspect").addEventListener("click", () => output(false));
    get("read").disabled = false;
    get("progress").textContent = "";
  } catch {
    get("progress").textContent = text.bridgeError;
  }
}

start();

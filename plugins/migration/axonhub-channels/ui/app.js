import { channelFile, duplicateNames, readBatch, backupBatch, sealBackup, MAX_BACKUP_BYTES } from "./export.js";

const strings = {
  en: {
    heading: "Export channels",
    purpose: "To transfer API keys and OAuth credentials, use the owner’s built-in backup tool. Select Channels only, save the JSON, then open it here. Keep the original backup private.",
    privacy: "The backup stays in this page. Save the transfer code separately before downloading. The live channel list contains settings only.",
    choose: "Open channel backup", prepare: "Encrypt selection", code: "Transfer code · store separately from the file",
    reveal: "Show code", hide: "Hide code", confirm: "I saved the code separately", mixed: "All statuses",
    backupError: "Choose a channels-only backup JSON up to 32 MiB. Remove all other backup categories.",
    insecure: "Encrypted migration needs HTTPS or a local secure context. No unencrypted backup will be saved.",
    backupRow: "Incomplete channel backup record.", sealing: "Encrypting…", reset: "Clear",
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
    purpose: "要迁移 API 密钥和 OAuth 凭据，请所有者在系统备份中只勾选「渠道」，下载 JSON 后在这里打开。原备份含敏感数据，请妥善保管。",
    privacy: "备份只在当前页面处理。请将迁移码与文件分开保管。「读取并预览渠道」仅导出不含凭据的配置。",
    choose: "打开渠道备份", prepare: "加密选中渠道", code: "迁移码 · 与文件分开保管",
    reveal: "显示迁移码", hide: "隐藏迁移码", confirm: "我已单独保存迁移码", mixed: "全部状态",
    backupError: "请使用不超过 32 MiB 的 JSON 备份，只勾选「渠道」，取消其余备份项。",
    insecure: "加密迁移需要 HTTPS 或本机安全环境。不会降级为明文备份。",
    backupRow: "渠道备份记录不完整。", sealing: "正在加密…", reset: "清空",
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
let backup = null;
let prepared = null;
let activeGroup = "mixed";
let omitted = 0;
let reading = false;

function element(tag, value) {
  const result = document.createElement(tag);
  result.textContent = value;
  return result;
}

function clearFile() {
  revision++;
  prepared = null;
  get("code").value = "";
  get("code").type = "password";
  get("reveal").textContent = text.reveal;
  get("transfer").hidden = true;
  get("confirm").checked = false;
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
  get("count").textContent = text.count(n, omitted);
  get("inspect").hidden = Boolean(backup);
  get("save").textContent = backup ? text.prepare : text.save;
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
  entries.push({ input, channel, backup: row.backup });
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

function reset() {
  clearFile();
  get("groups").replaceChildren();
  get("rows").replaceChildren();
  get("next").hidden = get("preview").hidden = true;
  get("backup").value = "";
  entries = [];
  backup = next = null;
  get("progress").textContent = "";
}

function show(batch) {
  next = batch.next;
  get("progress").textContent = batch.total
    ? text.batch(batch.offset + 1, batch.offset + batch.rows.length, batch.total) : text.empty;
  get("preview").hidden = !batch.rows.length;
  get("next").hidden = next === null;
  const groups = ["mixed", "enabled", "disabled", "archived"];
  const buttons = new Map();
  const select = group => {
    activeGroup = group;
    entries = [];
    omitted = 0;
    for (const [key, button] of buttons) button.setAttribute("aria-pressed", String(key === group));
    const rows = [];
    for (const [index,row] of batch.rows.entries()) {
      if (group !== "mixed" && row.channel?.status !== group) continue;
      if (row.reason) omitted++;
      rows.push(preview(row, batch.offset + index + 1));
    }
    get("rows").replaceChildren(...rows);
    updateSelection();
  };
  for (const group of groups) {
    const count = batch.rows.filter(row => row.channel && (group === "mixed" || row.channel.status === group)).length;
    const button = element("button", text[group] + " · " + count);
    button.disabled = count === 0 && group !== "mixed";
    button.dataset.group = group;
    button.addEventListener("click", () => { if (activeGroup !== group) select(group); });
    buttons.set(group, button);
  }
  const resetButton = element("button", text.reset);
  resetButton.addEventListener("click", reset);
  get("groups").replaceChildren(...buttons.values(), resetButton);
  select("mixed");
}

async function read(previous, localFile) {
  if (reading) return;
  reading = true;
  const currentBackup = previous && backup;
  reset();
  const op = revision;
  get("read").disabled = get("choose").disabled = true;
  get("progress").textContent = text.loading;
  try {
    if (localFile || currentBackup) {
      if (!globalThis.crypto?.subtle) {
        get("progress").textContent = text.insecure;
        return;
      }
      if (localFile && localFile.size > MAX_BACKUP_BYTES) throw new RangeError();
      const data = currentBackup || JSON.parse(await localFile.text());
      const batch = backupBatch(data, previous ?? 0);
      if (op !== revision) return;
      backup = data;
      show(batch);
    } else {
      const batch = await readBatch(bridge, previous, (n, total) => {
        if (op === revision) get("progress").textContent = text.reading(n, total);
      });
      if (op === revision) show(batch);
    }
  } catch {
    if (op !== revision) return;
    reset();
    get("progress").textContent = localFile || currentBackup ? text.backupError : text.readError;
  } finally {
    reading = false;
    get("read").disabled = get("choose").disabled = false;
  }
}

async function output(download) {
  const current = revision;
  try {
    if (backup && !prepared) {
      get("save").disabled = true;
      get("result").textContent = text.sealing;
      const sealed = await sealBackup(entries.filter(row => row.input.checked));
      if (revision !== current) return;
      prepared = sealed.file;
      get("result").textContent = "";
      get("transfer").hidden = false;
      get("code").value = sealed.code;
      get("save").textContent = text.save;
      get("reveal").focus();
      return;
    }
    if (backup && (!download || !get("confirm").checked)) return;
    const file = backup ? prepared : channelFile(selected());
    if (!download) {
      const content = await file.text();
      if (revision !== current || backup) return;
      get("json").value = content;
      get("source").hidden = false;
      get("json").select();
      return;
    }
    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(file);
    anchor.download = "wivre-" + activeGroup + (backup ? "-sealed" : "") + ".wivchannels";
    document.body.append(anchor);
    try {
      anchor.click();
    } finally {
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(anchor.href), 30000);
    }
  } catch (error) {
    if (revision !== current) return;
    if (backup) updateSelection();
    get("result").textContent = error instanceof RangeError ? text.sizeError : backup ? text.insecure : text.saveError;
  }
}

async function start() {
  try {
    const { locale } = await bridge.ready();
    text = strings[locale?.startsWith("zh") ? "zh" : "en"];
    document.documentElement.lang = locale;
    document.title = text.heading;
    for (const el of document.querySelectorAll("[data-label]")) el.textContent = text[el.dataset.label];
    get("choose").disabled = false;
    get("choose").addEventListener("click", () => get("backup").click());
    get("backup").addEventListener("change", () => {
      const file = get("backup").files?.[0];
      if (file) read(null, file);
    });
    get("reveal").addEventListener("click", () => {
      const reveal = get("code").type === "password";
      get("code").type = reveal ? "text" : "password";
      get("reveal").textContent = reveal ? text.hide : text.reveal;
      if (reveal) get("code").select();
    });
    get("confirm").addEventListener("change", () => {
      get("save").disabled = !prepared || !get("confirm").checked;
    });
    window.addEventListener("pagehide", reset);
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

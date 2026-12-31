const copy = {
  en: {
    title: "Star history",
    lead: "Wivre retrieves the star count for tinelese/wivre from GitHub and the chart from star-history.com.",
    loading: "Loading…",
    loadingRepo: "Reading the repository…",
    loadingChart: "Reading the star history chart…",
    repo: "Repository",
    stars: "Stars",
    url: "Address",
    chartAlt: "Star history chart for tinelese/wivre",
    http: (name, status, body) => (body ? `${name} returned HTTP ${status}: ${body}` : `${name} returned HTTP ${status}.`),
    bridge: (code) => `Host request failed: ${code}`,
    badJSON: "GitHub returned a response that is not JSON.",
    badRepo: "GitHub did not return a repository name and star count.",
    badChart: "star-history returned a response that is not an SVG chart.",
    none: "None",
  },
  zh: {
    title: "Star 历史",
    lead: "Wivre 从 GitHub 获取 tinelese/wivre 的 Star 数，从 star-history.com 获取历史图。",
    loading: "正在加载…",
    loadingRepo: "正在读取仓库…",
    loadingChart: "正在读取 star 历史图…",
    repo: "仓库",
    stars: "Star 数",
    url: "地址",
    chartAlt: "tinelese/wivre 的 star 历史图",
    http: (name, status, body) => (body ? `${name} 返回 HTTP ${status}：${body}` : `${name} 返回 HTTP ${status}。`),
    bridge: (code) => `宿主请求失败：${code}`,
    badJSON: "GitHub 返回的内容不是 JSON。",
    badRepo: "GitHub 没有返回仓库名和 star 数。",
    badChart: "star-history 返回的内容不是 SVG 图。",
    none: "无",
  },
};

export function copyFor(locale) {
  return String(locale || "").toLowerCase().startsWith("zh") ? copy.zh : copy.en;
}

export function excerpt(body) {
  const text = String(body || "").replace(/\s+/g, " ").trim();
  if (text.length <= 160) {
    return text;
  }
  return `${text.slice(0, 157)}…`;
}

export function formatCount(value, locale) {
  return new Intl.NumberFormat(locale || undefined).format(value);
}

export function chartURL(theme) {
  const query = new URLSearchParams({
    repos: "tinelese/wivre",
    type: "date",
    legend: "top-left",
  });
  if (theme === "dark") {
    query.set("theme", "dark");
  }
  return `https://api.star-history.com/chart?${query.toString()}`;
}

export function svgDataURL(svg) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// Render from the very same checked Markdown that appears on GitHub.
// All assets are local. The exported book needs no scripts or network access.
import { copyFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const tmp = process.env.RUNNER_TEMP;
const root = join(tmp, 'book');
const { marked } = createRequire(join(tmp, 'manual-tools/package.json'))('marked');
const { locales, chapters, version, readmes, englishMirror } = JSON.parse(readFileSync(join(tmp, 'chapters.json')));
const lang = { en: 'English', zh: '简体中文', ja: '日本語', ko: '한국어', es: 'Español', 'zh-TW': '繁體中文', fr: 'Français', ru: 'Русский' };
const toc = { en: 'Contents', zh: '目录', ja: '目次', ko: '목차', es: 'Índice', 'zh-TW': '目錄', fr: 'Sommaire', ru: 'Содержание' };
const overview = { en: 'About Wivre', zh: '认识 Wivre', ja: 'Wivre について', ko: 'Wivre 소개',
  es: 'Acerca de Wivre', 'zh-TW': '認識 Wivre', fr: 'Découvrir Wivre', ru: 'О Wivre' };
const directory = { en: 'All guides', zh: '全部指南', ja: 'ガイド一覧', ko: '전체 가이드',
  es: 'Todas las guías', 'zh-TW': '所有指南', fr: 'Tous les guides', ru: 'Все руководства' };
const escape = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const content = filename => readFileSync(join(root, filename), 'utf8');
const titleOf = src => /^# (.+)$/m.exec(src)?.[1] || 'Wivre';
const file = (locale, chapter) => 'docs/' + locale + '/' + chapter + '.md';
const titles = Object.fromEntries(locales.map(locale => [locale, chapters.map(chapter => titleOf(content(file(locale, chapter))))]));
const pages = readdirSync(root, { recursive: true }).filter(name => name.endsWith('.md'));
copyFileSync(fileURLToPath(new URL('./style.css', import.meta.url)), join(root, 'style.css'));

function heading({ tokens, depth }) {
  const text = this.parser.parseInline(tokens);
  const id = text.replace(/<[^>]+>/g, '').replace(/&[^;]+;/g, '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}_ -]/gu, '').replaceAll(' ', '-');
  return '<h' + depth + ' id="' + escape(id) + '">' + text + '</h' + depth + '>\n';
}

function render(path) {
  const dir = dirname(path);
  const base = relative(dir, '.') || '.';
  const readme = path === englishMirror ? 'en' : locales.find(l => path === readmes[l]);
  const locale = readme || locales.find(l => path.startsWith('docs/' + l + '/')) || 'en';
  const selected = chapters.findIndex(k => file(locale, k) === path);
  const source = content(path);
  const title = readme ? overview[locale] : path === 'docs/index.md' ? directory[locale] : escape(titleOf(source));
  const language = locale === 'zh' ? 'zh-CN' : locale;
  const href = dest => relative(dir, dest).replace(/\.md$/, '.html');
  const project = '<a class="project" href="' + href(readmes[locale]) + '"' +
    (readme ? ' aria-current="page"' : '') + '>' + overview[locale] + '</a>';
  const links = chapters.map((k, i) => {
    const dest = href(file(locale,k));
    const style = i === selected ? ' aria-current="page"' : '';
    return '<a href="' + dest + '"' + style + '><b>' + String(i).padStart(2, '0') + '</b><span>' +
      escape(titles[locale][i]) + '</span></a>';
  }).join('');
  // The README already has its own centered picker, with links to the other READMEs.
  const picker = readme ? '' : '<div class="languages">' + locales.map(l => {
    const other = selected >= 0 ? file(l, chapters[selected]) : readmes[l];
    return '<a href="' + href(other) + '" lang="' + (l === 'zh' ? 'zh-CN' : l) + '"' +
      (l === locale ? ' aria-current="true"' : '') + '>' + lang[l] + '</a>';
  }).join('') + '</div>';
  let md = source;
  if (selected >= 0) {
    md = source.slice(source.indexOf('\n# ') + 1);
    assert(md.startsWith('# '), path);
  }
  const renderer = new marked.Renderer();
  renderer.heading = heading;
  const article = marked.parse(md, {
    renderer,
    gfm: true,
    walkTokens(token) {
      if (token.type === 'link' && !/^[a-zA-Z][\w.+-]*:/.test(token.href)) {
        token.href = token.href.replace(/\.md(?=[?#]|$)/, '.html');
      }
    },
  }).replace(/<table>/g, '<div class="table" tabindex="0"><table>').replace(/<\/table>/g, '</table></div>')
    // GitHub READMEs also contain hand-authored HTML links outside Markdown tokens.
    .replace(/(<a\s[^<>]*?href=")(?![a-z][a-z\d+.-]*:|\/\/)([^"#?]+)\.md(?=["?#])/gi, '$1$2.html');
  const html = `<!doctype html>
<html lang="${language}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self' file:; img-src 'self' file: data:; base-uri 'none'; form-action 'none'">
  <title>${title} · Wivre</title>
  <link rel="icon" href="${base}/frontend/public/wivre-icon.png">
  <link rel="stylesheet" href="${base}/style.css">
</head>
<body>
<header><div>
  <a class="brand" href="${href(readmes[locale])}"><img src="${base}/frontend/public/wivre-mark.png" alt="">Wivre</a>
  <span class="version">v${version}</span>
  <a class="directory-link" href="${href('docs/index.md')}">${directory[locale]}</a>
  <a class="source" href="https://github.com/tinelese/wivre/releases">GitHub ↗</a>
</div></header>
<div class="shell">
  <aside>${project}<div class="toc">${toc[locale]}</div><nav aria-label="${toc[locale]}">${links}</nav></aside>
  <main>
    <details class="small"><summary>${toc[locale]}</summary>${project}<nav>${links}</nav></details>
    ${picker}
    <article${readme ? ' class="readme"' : path === 'docs/index.md' ? ' class="directory"' : ''}>${article}</article>
  </main>
</div>
</body>
</html>
`;
  writeFileSync(join(root, path.replace(/\.md$/, '.html')), html);
}

for (const path of pages) render(path);
// Opening the ZIP starts at the complete project page with the same language picker as GitHub.
copyFileSync(join(root, readmes.en.replace(/\.md$/, '.html')), join(root, 'index.html'));
const assets = readdirSync(root, { recursive: true }).filter(p => p.endsWith('.html'));
for (const page of assets) {
  for (const match of content(page).matchAll(/ (href|srcset|src)="([^"]+)"/g)) {
    const target = match[2].split(/[?#]/)[0];
    if (match[1] !== 'href') {
      assert(!/^(?:[a-z][\w.+-]*:|\/\/)/i.test(target), page + ' loads external media ' + target);
    }
    if (!target || target.startsWith('https:') || target.startsWith('http:') || target.startsWith('mailto:')) continue;
    const path = resolve(root, dirname(page), decodeURIComponent(target));
    assert(path.startsWith(root + '/') && existsSync(path), page + ' → ' + target);
  }
}
console.log('Generated ' + assets.length + ' HTML files. All bundled assets present.');

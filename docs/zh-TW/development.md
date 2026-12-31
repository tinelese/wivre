**[Wivre](../../README.zh-TW.md)**  /  [Wivre 使用指南](index.md)  /  12

[English](../en/development.md) · [简体中文](../zh/development.md) · [日本語](../ja/development.md) · [한국어](../ko/development.md) · [Español](../es/development.md) · **繁體中文** · [Français](../fr/development.md) · [Русский](../ru/development.md)

# 參與開發

先準備可重現問題的最小範例。供應商預設組態與請求掛鉤請見[擴充功能指南](extensions.md)。修改閘道時，請附上用戶端格式、使用模擬資料的最小請求與預期結果。安全問題請透過[私密管道](../../SECURITY.md)回報。

## 從原始碼建置

原生相依套件請見[建置指南](../../BUILDING.md)。閘道的 GitHub Actions 環境使用 Go 1.27.5、Node.js 26.15.1 及 pnpm 12.31.0。在已安裝 Git、Make 與 C 編譯器的 Linux 環境中，從全新簽出的原始碼開始。

```sh
git clone https://github.com/tinelese/wivre.git
cd wivre
pnpm --dir frontend install --frozen-lockfile
make build
./wivre version
```

`make build` 會將主控台打包至伺服器。請依[命令列](cli.md)指南使用新資料庫啟動。[CI 工作流程](../../.github/workflows/)列出發行檢查項目。發佈由專案維護者執行。

## 修改位置

| Wivre | Git |
|---|---|
| CLI | [cmd/wivre](../../cmd/wivre/) · [cmd/wivre-plugin](../../cmd/wivre-plugin/) |
| HTTP · GraphQL | [internal/server](../../internal/server/) · [internal/ent/schema](../../internal/ent/schema/) |
| LLM | [llm/pipeline](../../llm/pipeline/) · [llm/transformer](../../llm/transformer/) |
| Web · Desktop · Android | [frontend/src](../../frontend/src/) · [cmd/wivre-desktop](../../cmd/wivre-desktop/) · [android](../../android/) |
| CI | [scripts/wivre](../../scripts/wivre/) · [.github/workflows](../../.github/workflows/) |

根目錄、`llm/` 與 `cmd/wivre-desktop/` 是獨立的 Go 模組。請在對應模組中執行 Go 指令。修改 Ent 結構描述與 GraphQL 來源定義後，在根目錄執行 `make generate` 並檢查差異。請附上迴歸測試，說明對延遲、記憶體與儲存資料的影響。

## 為讀者翻譯

八種語言的指南應涵蓋相同的工作、範例與連結，行文依當地習慣調整。產品名稱、路徑、參數、模型 ID、API 欄位及介面原文維持不變。例如 `axonhubVersion` 與 `window.axonhub` 都是擴充功能 API 的一部分。英文與簡體中文的介面文字請同步更新。

[Issues](https://github.com/tinelese/wivre/issues/new/choose) · [Pull requests](https://github.com/tinelese/wivre/pulls) · [LICENSE](../../LICENSE) · [NOTICE](../../NOTICE) · [MODIFICATIONS](../../MODIFICATIONS.md)

---

← [API 速查](reference.md)　 · 　[Wivre 使用指南](index.md) →

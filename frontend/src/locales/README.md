# Wivre 界面语言

同一项功能在控制台、桌面面板和 Android 上应当含义一致。界面支持简体中文、英语、韩语、日语、西班牙语、俄语和法语。繁体中文另有阅读指南，操作名称沿用简体中文界面。

| 界面 | Web 目录 | 桌面目录中的文件 | Android 资源 |
|---|---|---|---|
| 简体中文 | `zh-CN` | `zh-Hans.json` | `values-zh` |
| English | `en` | `en.json` | `values` |
| 한국어 | `ko` | `ko.json` | `values-ko` |
| 日本語 | `ja` | `ja.json` | `values-ja` |
| Español | `es` | `es.json` | `values-es` |
| Русский | `ru` | `ru.json` | `values-ru` |
| Français | `fr` | `fr.json` | `values-fr` |

[语言选择与回退](../lib/device-language.ts) · [本地词条加载](../lib/i18n.ts) · [桌面面板](../../../cmd/wivre-desktop/locales/) · [Android](../../../android/app/src/main/res/) · [Windows 安装器](../../../scripts/wivre/windows/setup_text.h)

## 信达雅与零翻译

1. **信**。对照实际操作确认动作、对象、影响范围、生效时间、是否收费以及能否撤销。供应商明确声明的并发上限和一次测试中成功重叠的请求数应分开表述。未报价、零价、未验证和验证失败也各自有明确含义。
2. **达**。按照目标语言习惯重组语序。按钮使用简短动词，确认框说明后果，错误提示提供可以执行的下一步。目录、按钮、帮助和截图采用同一术语。需要用户复制的值与说明文字分开显示。
3. **雅**。用自然、简洁的产品用语。长文案在窄屏、放大字体和高对比度下也应读得完。时间、数字、货币及复数采用当前语言的规则，协议中的数字和日期仍按协议编码。
4. **零翻译**。原样保留品牌、供应商与模型 ID、命令、代码、路径、URL、环境变量、请求头、API 字段和用户输入。例如 `Wivre`、`OpenAI`、`previous_response_id`、`WIVRE_PLUGIN_MARKETS`、`/v1/models`。可翻译周围的解释。插件提供多语言标题时优先读取与界面匹配的标题，作者只提供单个字符串时直接显示。

## 修改一条文案

在七个目录的同名 JSON 文件中补齐消息。Web 使用 `{{count}}`，桌面使用 `{n}`，Android 使用 `%1$s` 等位置参数。可按语序移动参数，保留名称、类型和出现次数。带数量的消息遵循目标语言复数规则，例如俄语可能还需要 `_few`、`_many`。日期控件使用 [dateLocale](../lib/date-locale.ts)。

在 GitHub Actions 的 [Hosted verification](../../../.github/workflows/hosted.yml) 中选择 `web` 检查键名、变量、术语和类型，再用 `showcase` 检查切换语言、搜索、长文本和浅深色截图。桌面和 Android 的验收分别见 [native](../../../.github/workflows/native.yml) 与 [device](../../../.github/workflows/device.yml)。仍需逐条复核价格、权限、删除、网络共享等有实际后果的文案。

`check_translations.sh` 和 `check_translation_keys.sh` 属于早期的中英文辅助脚本。动态生成的键、复数和回退可能被误报，避免根据扫描结果自动删除词条。

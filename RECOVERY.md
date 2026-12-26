# 换机恢复 Wivre

这份说明针对私有开发环境。运行中的实例还需要独立保存数据、配置和密钥。

## 恢复源码

在新的受信任服务器上使用有权限的账户读取两个仓库。先在干净目录检出选定版本，记录提交号。

```bash
git clone --branch main --single-branch git@github.com:tinelese/wivre-recovery.git wivre
git clone --branch main --single-branch git@github.com:tinelese/wivre-plugins-recovery.git wivre-plugins
git -C wivre rev-parse HEAD
git -C wivre-plugins rev-parse HEAD
```

主仓库存放服务端、网页、桌面、Android、插件开发工具和示例。独立仓库存放可分发的目录、签名、公钥和五个插件包。Go 模块标识与目录中的逻辑地址保留 Wivre 的正式名称，默认市场从服务端自带快照读取。

1. 按 [构建说明](BUILDING.md) 准备环境。在有完整内置目录的提交上可直接重新构建，无需签名私钥。
2. 在隔离测试环境执行 `node scripts/wivre/catalog-smoke.mjs /path/to/wivre-plugin ../wivre-plugins`，核对两份目录、包摘要和签名。若两仓库的最新版本不同，先找回匹配同一快照的提交。
3. 用新的空数据目录做首次启动演练。确认 Web、桌面与移动管理入口，再对实例的备份副本做恢复演练。不要在原库上试运行新版本。
4. 每次修改完成后先推送到相应私有仓库，比较当前提交与远端分支。发布新目录时，两个仓库应使用同一套签名文件。

```bash
git push origin HEAD:main
test "$(git rev-parse HEAD)" = "$(git ls-remote origin refs/heads/main | cut -f1)"
```

## 已安装旧插件时

重新签发目录会用到签名私钥。私钥与源码分开保管，另存一份只有所有者能读取的离线备份。勿把私钥放到仓库、构建日志和安装包里。索引有效期取自签名文件 `registry.json` 的 `expires` 字段。新签名应先在内部验证，再整体替换快照。

2026 年 12 月恢复工作启用了新的评审签名密钥。已安装插件的来源身份由目录 ID、索引地址和公钥共同决定。任一项变化都可能出现来源冲突。新安装不需要迁移。已经使用旧来源的实例可以保留原安装，确认发布者并完成备份后再安排切换。

- 记录旧版本、启用状态、授权、配置、网络权限和依赖该插件的业务。核对新发布者公钥，确认新版本内容及所需权限。
- 在独立副本验证恢复步骤。卸载会清除该次安装的键值数据。选择清除托管表会引起额外的数据删除。不要直接改库中的来源标识。
- 确有切换需求时，先停用并检查依赖，再明确卸载、按新来源安装并重新授权。恢复可迁移配置，验证后再启用。数据无法完整恢复时继续保留原实例。
- Android 调试包使用环境独立的调试签名。签名不匹配时无法直接覆盖安装，请先保护设备端配置。正式发行需要单独管理并备份发行密钥。

## 实例资料与回退

数据库、上传对象、外部存储、实例配置、证书和用户密钥不在源码仓库里。使用数据库自身支持的一致性备份，连同需要的外部对象和密钥在另一处受控存储保存。SQLite 的 WAL 中可能还有已提交内容。使用在线备份接口或停机后的一致副本，避免单独复制运行中的主文件。空间优化与验证步骤见 [STORAGE.md](STORAGE.md)。

回退时配对使用原应用版本、数据库快照和外部文件。在副本验证项目、渠道、插件、权限和代表性请求，再决定切换流量。归档的 SHA-256 只能证明文件内容与清单相符，仍需单独验证业务恢复。

## 本次恢复的评审目录

独立目录的配套提交为 [2ac6d8436b](https://github.com/tinelese/wivre-plugins-recovery/commit/2ac6d8436b48dd09a0a6dd1482d6e6bd1e49842e)。签名有效期至 2027-03-26 07:39:53 UTC。新公钥原始字节的 SHA-256 为 `cabc95ed1df3b3d60fc384da8f814fa208024ef1b7649c88cff577408183f7ad`。索引摘要为 `3cd388383b6aac15d6e297141914301261e31a0d3f5e36573bd6e1159859edc0`。五个插件包均通过[原始摘要清单](scripts/wivre/acceptance/beta9-packages.sha256)核对。

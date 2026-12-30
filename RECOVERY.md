# 换机恢复 Wivre

## 从 Wivre Beta23 或 Beta24 升级到 Beta25

1. 停止本机网关并完全退出托盘程序。保留旧程序和整个数据目录的副本，并另存配置、密钥与外置对象。运行中的 SQLite 请用在线备份，切勿只复制主文件。
2. 先在隔离目录用 Beta25 打开 Wivre 副本。首次启动按页转换尚未升级的 Wivre 记录。确认项目、渠道、请求、用量、模型价格及流式回放后再切换。没有 Wivre 来源字段的 AxonHub 数据库会被拒绝，请使用空的 Wivre 数据目录。
3. 回退时关闭 Beta25，用与快照对应的旧版程序打开另一份升级前快照。保留升级后的库用于核对新增业务。Beta23 无法读取新版二进制帧，请勿在同一库上降级。参阅[存储说明](STORAGE.md)。
4. 若使用过 Beta24 临时版的本地预算，升级后这项限制不再参与调度。供应商配额需要上游接口或匹配的查询扩展。请在切换前核对账号和路由策略。
5. Android 调试版按版本隔离，安装新调试包不会自动搬运旧数据。请保留旧应用及单独的备份。

[当前预览版与历史包](PREVIEW.md) · [平台验收](WIVRE-STATUS.md) · [桌面资料恢复](#找到桌面版资料)

候选包附有 SHA-256 清单。对应 GitHub Actions 的评审包还包含构建摘要、源码核对与验证记录。Actions 下载保留 30 天，验证记录保留 14 天。需要长期保留时，请另存安装包、评审包和本文。

公开主仓库包含重建应用所需的源码和已签名的插件快照。当前开发检出位于新 VPS 的 `/var/lib/wivre-ci/rapid`，代码同步到 GitHub。用户电脑无需保存完整开发工作树和 Git 历史。实例数据、配置和密钥需要独立备份。此仓库的 Git 历史从恢复快照开始。

## 新 VPS 恢复现状

旧 VPS 的停用文件和托管备份按服务商给出的第 9 条无法由账户或支持人员访问，不能从该实例导出数据。本次新 VPS 是一个干净实例，没有旧数据库、所有者密钥、供应商凭据、插件私有数据或历史请求可供恢复。公开 GitHub 仓库保存的是源码和测试资料，不包含这些业务数据。

新 VPS 的 Wivre 服务使用独立系统用户运行，仅监听 127.0.0.1:18090。2026 年 12 月 29 日已从 Beta10 更新到 [Beta20 构建 ae3e64acb5](https://github.com/tinelese/wivre-recovery/actions/runs/52492925056)。程序由 `/opt/wivre-runtime/current` 指向对应版本目录。SQLite 数据存放在权限为 0700 的 `/var/lib/wivre`。更新前通过 SQLite 在线备份在隔离目录预演，随后留存停机快照和旧程序。更新后验证了健康接口、管理页面、实例标识和 SQLite 完整性。快照在 `/var/backups/wivre` 下仅供管理员读取。快照位于同一台 VPS，仍需另存到受控的异地存储。

当前数据库尚未创建所有者，也没有导入旧服务器资料。

从使用 Wivre 的电脑建立 SSH 转发，再在该电脑打开回环地址。不要把网关监听改为公网地址。

```bash
ssh -p 24180 -L 18090:127.0.0.1:18090 root@fr5.switched.cloud
```

访问 `http://127.0.0.1:18090/` 完成新实例首次初始化。此初始化只针对新数据库，不能找回被停用 VPS 的账户、渠道或项目。

## 按需取回

|需要恢复的内容|从哪里取回|如何核对|
|---|---|---|
|可运行的预览版|已另存的版本目录或 GitHub Actions 的 `Wivre-beta20-linux-<提交号>` 产物|先核对归档摘要，解压后在同一目录检查 `SHA256SUMS` 与评审包的 `evidence/build.json`|
|开发环境|主仓库的指定提交|核对 `git rev-parse HEAD`，再按构建说明从干净环境重建|
|插件目录|主仓库内置快照，维护者可另取私有仓库|核对配套提交、目录公钥、签名、有效期与五个插件包|
|业务实例|自行保管的一致数据库备份和外部文件|在独立目录试恢复，确认所有者、项目、权限、凭据依赖、历史与计量|
|后续发行和目录续签|由持有人保管的独立签名资料|核对发布者身份与恢复能力，私钥不得提交到 GitHub|

Actions 的安装包保留期配置为 30 天，验证记录为 14 天。需要长期使用的安装包、清单和评审资料应另存。只在个人电脑上试用时，下载并解压相应安装包即可。源码和 Git 历史可留在 GitHub 与开发服务器。更换开发服务器不需要从旧 VPS 取得工作目录。

## 恢复源码

在受信任的开发服务器上执行。保留选定提交号，便于与对应的验证记录和二进制核对。

```bash
git clone --branch main --single-branch https://github.com/tinelese/wivre-recovery.git wivre
git -C wivre rev-parse HEAD
```

仅目录维护者需要第二个仓库。从应用版本读取配套目录的提交号，按该提交检出。仅需构建和使用应用时跳过这一步。

```bash
git clone --branch main --single-branch git@github.com:tinelese/wivre-plugins-recovery.git wivre-plugins
git -C wivre-plugins switch --detach "$(cat wivre/scripts/wivre/acceptance/catalog-revision.txt)"
```

主仓库存放服务端、网页、桌面、Android、插件开发工具和示例。独立仓库存放可分发的目录、签名、公钥和五个插件包。Go 模块标识与目录中的逻辑地址保留 Wivre 的正式名称，默认市场从服务端自带快照读取。

1. 按 [构建说明](https://github.com/tinelese/wivre-recovery/blob/main/BUILDING.md) 准备环境。在有完整内置目录的提交上可直接重新构建，无需签名私钥。
2. 从主仓库根目录执行 `node scripts/wivre/catalog-smoke.mjs /path/to/wivre-plugin`，复核包摘要、签名和有效期。已检出配套仓库时，可在命令末尾追加 `../wivre-plugins` 逐字节比对。
3. 用新的空数据目录做首次启动演练。确认 Web、桌面与移动管理入口，再对实例的备份副本做恢复演练。不要在原库上试运行新版本。
4. 维护者每次修改完成后先推送到相应仓库，比较当前提交与远端分支。发布新目录时，两个仓库应使用同一套签名文件。

```bash
git push origin HEAD:main
test "$(git rev-parse HEAD)" = "$(git ls-remote origin refs/heads/main | cut -f1)"
```

## 换机后更新变更清单

维护者可用主仓库中的 [source-changes.py](https://github.com/tinelese/wivre-recovery/blob/main/scripts/wivre/source-changes.py) 从固定的 AxonHub 树和 Wivre 暂存区重新生成 [MODIFICATIONS.tsv](https://github.com/tinelese/wivre-recovery/blob/main/MODIFICATIONS.tsv)。[生成方法](https://github.com/tinelese/wivre-recovery/blob/main/MODIFICATIONS.md#regenerating-the-register)包含只读核对和更新命令。原始文件名、模式及对象编号清单的摘要已固定。工具只需原仓库的树信息，不需要旧开发机上的脚本或完整 Git 历史。普通使用与重新构建应用无需这一步。

## 已安装旧插件时

重新签发目录会用到签名私钥。私钥与源码分开保管，另存一份只有所有者能读取的离线备份。勿把私钥放到仓库、构建日志和安装包里。索引有效期取自签名文件 `registry.json` 的 `expires` 字段。新签名应先在内部验证，再整体替换快照。

2026 年 12 月恢复工作启用了新的评审签名密钥。已安装插件的来源身份由目录 ID、索引地址和公钥共同决定。任一项变化都可能出现来源冲突。新安装不需要迁移。已经使用旧来源的实例可以保留原安装，确认发布者并完成备份后再安排切换。

- 记录旧版本、启用状态、授权、配置、网络权限和依赖该插件的业务。核对新发布者公钥，确认新版本内容及所需权限。
- 在独立副本验证恢复步骤。卸载会清除该次安装的键值数据。选择清除托管表会引起额外的数据删除。不要直接改库中的来源标识。
- 确有切换需求时，先停用并检查依赖，再明确卸载、按新来源安装并重新授权。恢复可迁移配置，验证后再启用。数据无法完整恢复时继续保留原实例。
- Android 调试包使用环境独立的调试签名。签名不匹配时无法直接覆盖安装，请先保护设备端配置。正式发行需要单独管理并备份发行密钥。

## 找到桌面版资料

|平台|本机网关的用户资料目录|
|---|---|
|Windows|`%APPDATA%\Wivre`|
|macOS|`~/Library/Application Support/Wivre/`|
|Linux|`~/.config/wivre-desktop/`|

Windows 安装版与便携版使用同一用户资料目录。移动程序、重装或解压到新位置并不会创建全新的本机实例。想要隔离试用时请使用新的系统用户或独立的测试环境。

备份之前先确认使用的是本机模式。若当前管理远程网关，请在远程服务端另做一致备份。桌面书签和 Android 实例列表里没有远程数据库。

1. 在本机记录当前版本和网关标识。确认没有请求写入，再停止本机网关并退出托盘程序。仅关闭窗口可能仍有后台进程。
2. 在受控位置保留完整用户资料目录。默认数据库为 `wivre.db`，还要保留 `config.yml`、`owner.secret` 及其他实际使用的文件。保护原文件权限与所需外部对象，不要将实例资料传到代码仓库或附在公开问题中。
3. **启动前检查目标路径。** 桌面首次生成的 `config.yml` 内，`db.dsn` 和 `log.file.path` 使用绝对路径。换系统账户、换目录或跨系统时，直接沿用旧配置可能仍写入原库。请在副本中先检查这两个字段及其他外部依赖。保留原始备份不变。
4. 对仅用默认设置的本机 SQLite 实例，可在空白目标资料目录内先放入一致的 `wivre.db` 副本和配套的 `owner.secret`，将原 `config.yml` 留在备份中。启动本机网关会为新目录生成默认配置。核对新配置中的数据库和日志路径。自定义设置、外部数据库、插件数据、上传对象和证书需分别处理。使用外部数据库时先准备隔离副本并手动校正连接配置，避免连回原实例。
5. 在隔离用户下用原版本和资料副本试恢复。核对网关标识、所有者登录、项目、渠道、插件及历史记录，再用单独的测试渠道检验一条请求。确认试写只出现在恢复副本中。
6. 若演练失败，保留原资料和演练报告。不要用失败副本覆盖原目录。若旧客户端仍在写入，先重新确定一致快照与切换时间。

## 实例资料与回退

数据库、上传对象、外部存储、实例配置、证书和用户密钥不在源码仓库里。使用数据库自身支持的一致性备份，连同需要的外部对象和密钥在另一处受控存储保存。SQLite 的 WAL 中可能还有已提交内容。使用在线备份接口或停机后的一致副本，避免单独复制运行中的主文件。空间优化与验证步骤见 [STORAGE.md](https://github.com/tinelese/wivre-recovery/blob/main/STORAGE.md)。

回退时配对使用原应用版本、数据库快照和外部文件。在副本验证项目、渠道、插件、权限和代表性请求，再决定切换流量。归档的 SHA-256 只能证明文件内容与清单相符，仍需单独验证业务恢复。

## 本次恢复的评审目录

独立目录的配套提交为 [2ac6d8436b](https://github.com/tinelese/wivre-plugins-recovery/commit/2ac6d8436b48dd09a0a6dd1482d6e6bd1e49842e)。签名有效期至 2027-03-26 07:39:53 UTC。新公钥原始字节的 SHA-256 为 `cabc95ed1df3b3d60fc384da8f814fa208024ef1b7649c88cff577408183f7ad`。索引摘要为 `3cd388383b6aac15d6e297141914301261e31a0d3f5e36573bd6e1159859edc0`。五个插件包均通过[原始摘要清单](https://github.com/tinelese/wivre-recovery/blob/main/scripts/wivre/acceptance/beta9-packages.sha256)核对。

## 在隔离容器验证服务端

[容器演练](https://github.com/tinelese/wivre-recovery/actions/runs/51937923536)从本仓库的 Dockerfile 构建 Linux 镜像，并在只读根文件系统、非特权进程、独立 SQLite 目录的条件下启动。两次分别创建容器，核对健康接口、实例标识和内置管理页。该任务没有发布镜像。Compose 文件仅检查配置解析，数据库演练使用 SQLite。

下面的示例适用于普通 Linux 用户和新的本地试用目录。请先在受信任的构建环境准备好镜像 `wivre:1.0.0-beta9`。目录为空时会生成新实例。

```bash
mkdir -m 700 wivre-trial
docker run --rm --init --read-only --user "$(id -u):$(id -g)" \
  --cap-drop=ALL --security-opt=no-new-privileges --tmpfs /tmp:rw,nosuid,nodev \
  --mount "type=bind,source=$PWD/wivre-trial,target=/data" --workdir /data \
  --publish 127.0.0.1:8090:8090 \
  --env WIVRE_SERVER_HOST=0.0.0.0 --env WIVRE_SERVER_PORT=8090 \
  --env WIVRE_DB_DIALECT=sqlite3 \
  --env 'WIVRE_DB_DSN=file:/data/wivre.db?cache=shared&_fk=1&_pragma=journal_mode(WAL)' \
  wivre:1.0.0-beta9
```

浏览器打开 `http://127.0.0.1:8090/`。正常停止后，保留目录并再次执行 `docker run` 部分即可复核。同一时间只运行一个写入该目录的实例。挂载目录只能保留本机数据，仍须另存异地一致备份。

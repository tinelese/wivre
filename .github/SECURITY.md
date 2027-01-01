# Security policy

[Report a security issue privately](https://github.com/tinelese/wivre/security/advisories/new) · [普通问题与使用帮助](https://github.com/tinelese/wivre/issues/new/choose)

## Supported versions

Fixes are prioritized for the current `main` branch and the latest published release. Earlier releases may receive fixes when the issue is severe and a patch can be applied safely. Beta binaries carry the [signing status](../docs/en/install.md) of their specific release.

## Private reports

Use the private link above. If it is unavailable, request a private contact in a public issue without including technical details. Include the affected version or commit, deployment mode, component, expected and observed behavior, impact and a minimal reproduction using synthetic data.

Remove API keys, OAuth tokens, request bodies, user identifiers, backups and connection strings. Keep sensitive screenshots and logs out of public issues, discussions and pull requests.

请通过上方私密入口报告安全问题，注明版本、平台、部署方式、影响及使用模拟数据的最小复现步骤。不要公开密钥、令牌、请求内容、备份、数据库地址或用户资料。

## Scope and disclosure

Reports about account boundaries, project isolation, data handling, gateway integrations, dependencies and distribution are in scope. Reports that require physical access, unsupported modifications or high-volume traffic alone, or that only request optional headers without a concrete impact, are generally out of scope.

Maintainers aim to acknowledge a report within seven days, confirm affected versions and severity, prepare a fix before disclosure where feasible and credit reporters who request it. Allow time to investigate and coordinate disclosure.

Good-faith research is welcome when confined to your own data and systems, with no disruption, social engineering or physical attacks. Use the minimum activity necessary to demonstrate an issue, stop on confirmation and report promptly. The project considers work within these guidelines authorized for responsible disclosure.

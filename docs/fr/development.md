**[Wivre](README.md)**  /  [Guide de Wivre](index.md)  /  12

[English](../en/development.md) · [简体中文](../zh/development.md) · [日本語](../ja/development.md) · [한국어](../ko/development.md) · [Español](../es/development.md) · [繁體中文](../zh-TW/development.md) · **Français** · [Русский](../ru/development.md)

# Contribuer à Wivre

Commencez par un exemple reproductible. Pour les préréglages et les hooks de requête, consultez le [guide des extensions](extensions.md). Pour une modification de la passerelle, indiquez le format du client, une requête minimale avec des données fictives et le résultat attendu. Signalez les problèmes de sécurité [en privé](../../.github/SECURITY.md).

## Compiler à partir des sources

Consultez le [guide de compilation](../development/BUILDING.md) pour les dépendances natives. GitHub Actions utilise Go 1.27.5, Node.js 26.15.1 et pnpm 12.31.0 pour la passerelle. Sous Linux, avec Git, Make et un compilateur C, partez d’une copie propre.

```sh
git clone https://github.com/tinelese/wivre.git
cd wivre
pnpm --dir frontend install --frozen-lockfile
make build
./wivre version
```

`make build` intègre la console au serveur. Suivez le guide [Ligne de commande](cli.md) pour démarrer avec une base vierge. Les [workflows de CI](../../.github/workflows/) définissent les contrôles de chaque version. La publication revient à la personne responsable du projet.

## Où intervenir

| Wivre | Git |
|---|---|
| CLI | [cmd/wivre](../../cmd/wivre/) · [cmd/wivre-plugin](../../cmd/wivre-plugin/) |
| HTTP · GraphQL | [internal/server](../../internal/server/) · [internal/ent/schema](../../internal/ent/schema/) |
| LLM | [llm/pipeline](../../llm/pipeline/) · [llm/transformer](../../llm/transformer/) |
| Web · Desktop · Android | [frontend/src](../../frontend/src/) · [cmd/wivre-desktop](../../cmd/wivre-desktop/) · [android](../../android/) |
| CI | [scripts/wivre](../../scripts/wivre/) · [.github/workflows](../../.github/workflows/) |

La racine, `llm/` et `cmd/wivre-desktop/` sont des modules Go distincts. Exécutez les commandes dans le module concerné. Modifiez les schémas Ent et les définitions GraphQL à la source, lancez `make generate` à la racine et examinez les différences. Ajoutez un test de non-régression et précisez les effets sur la latence, la mémoire ou les données stockées.

## Traduire pour le lectorat

Gardez les mêmes tâches, exemples et liens dans les huit guides. Utilisez les libellés de chaque interface. Conservez les noms de produits, commandes, chemins, ID de modèles et champs d’API tels que `wivreVersion` et `window.wivre`. Mettez à jour les sept langues de l’interface ensemble.

[Issues](https://github.com/tinelese/wivre/issues/new/choose) · [Pull requests](https://github.com/tinelese/wivre/pulls) · [LICENSE](../../LICENSE) · [NOTICE](../../NOTICE) · [MODIFICATIONS](../legal/MODIFICATIONS.md)

---

← [Référence de l’API](reference.md)　 · 　[Guide de Wivre](index.md) →

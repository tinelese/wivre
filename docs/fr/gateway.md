**[Wivre](../../README.md)**  /  [Guide de Wivre](index.md)  /  05

[English](../en/gateway.md) · [简体中文](../zh/gateway.md) · [日本語](../ja/gateway.md) · [한국어](../ko/gateway.md) · [Español](../es/gateway.md) · [繁體中文](../zh-TW/gateway.md) · **Français** · [Русский](../ru/gateway.md)

# Canaux, routage et consommation

Un **canal** regroupe l’adresse, les identifiants et les modèles du fournisseur. Un **projet** permet de délivrer des clés aux clients. Si le test du canal réussit mais que le client échoue, vérifiez d’abord le projet, les droits de la clé et l’identifiant du modèle.

## Ajouter ou modifier un canal

1. Dans **Providers**, sélectionnez le fournisseur et un mode d’authentification disponible. **API Format** définit le protocole. Pour OAuth, choisissez la connexion au compte correspondant. Importez `auth.json` uniquement depuis votre propre installation de confiance de Codex.

| | OAuth |
|---|---|
| OpenAI | Codex OAuth |
| Anthropic | Claude Code OAuth |
| Google | Gemini OAuth |
| xAI | Grok OAuth |

2. Vérifiez l’URL de base avant de récupérer les modèles. Pour le même service, laissez vide le champ de remplacement pour conserver les clés. Si la destination change, fournissez les identifiants correspondants. Saisissez une clé par ligne.

3. Confirmez les modèles sélectionnés. Ajustez au besoin le routage, le transport ou les nouvelles tentatives. Enregistrez et consultez les tentatives de la première requête pour identifier le canal et le modèle utilisés. **Sync Now** actualise immédiatement la liste enregistrée. Annuler la modification n’annule pas la synchronisation.

## Lire les indicateurs

Dans cet exemple, deux requêtes ont abouti et une a échoué. Seules les deux requêtes réussies ont fourni un relevé de 60 tokens chacune. On obtient **3 requêtes, 66,7 % de réussite, 2 relevés et 120 tokens**. Une requête peut donner lieu à plusieurs tentatives auprès des fournisseurs.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/gateway-usage-dark.png">
  <img src="../assets/gateway-usage-light.png" alt="Consommation de la passerelle. Deux requêtes sur trois ont abouti. Deux relevés sans tarif totalisent 120 tokens." width="100%">
</picture>

Par défaut, les totaux et les classements couvrent tout l’historique, le graphique les 30 derniers jours. Sélectionnez une période avant de les comparer.

**Gateway usage** · Comparez les canaux, les modèles, les clés d’API, les utilisateurs, les membres du projet ou les performances sur la même période. Cliquez sur l’ensemble de la zone d’un indicateur pour afficher son évolution. Les requêtes sont comptées à leur démarrage et les consommations à leur enregistrement. Autour de minuit, vérifiez le fuseau horaire affiché.

**Model Price** · Le tarif saisi pour le canal prime, y compris s’il est nul. Wivre consulte ensuite la bibliothèque de modèles, puis les estimations intégrées. Si seuls certains relevés sont chiffrés, le montant indiqué est un sous-total. En l’absence de tarif, le coût est inconnu. Vérifiez la facture du fournisseur.

**Provider quotas** affiche le solde du compte lorsque le fournisseur permet de le consulter. Le plafond de dépenses de la clé de projet se règle séparément. Pour ajouter un fournisseur, consultez [Consulter le solde du fournisseur](quota.md).

**Navigation & workspace** · Les vues personnelle et d’équipe partagent les données et les droits. Chaque vue garde ses raccourcis. Retrouvez une fonction dans **All features** avant de l’épingler dans la barre latérale ou la barre d’outils.

---

← [Connecter un client](clients.md)　 · 　[Sauvegarde et restauration](operations.md) →

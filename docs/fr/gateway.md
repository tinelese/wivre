**[Wivre](../../README.fr-FR.md)**  /  [Guide de Wivre](index.md)  /  05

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

2. Recherchez le fournisseur par son nom et vérifiez l’URL de base avant de charger les modèles. Les clés enregistrées sont masquées. Saisissez les nouvelles à raison d’une par ligne pour les ajouter à la liste. Vous pouvez annuler une suppression avant d’enregistrer. Le remplacement de toutes les clés demande confirmation. Si vous changez de destination, saisissez les identifiants correspondants.

3. Confirmez les modèles sélectionnés. Ajustez au besoin le routage, le transport ou les nouvelles tentatives. Enregistrez et consultez les tentatives de la première requête pour identifier le canal et le modèle utilisés. **Sync Now** actualise immédiatement la liste enregistrée. Annuler la modification n’annule pas la synchronisation.

## Lire et modifier la liste des canaux

Le menu des colonnes permet de choisir les champs visibles et leur ordre. Double-cliquez sur le poids ou la note pour les modifier, ou sélectionnez le crayon. Si un autre administrateur a modifié le canal, rechargez sa fiche avant d’enregistrer.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/showcase-fr-channels-dark.png">
    <img src="../assets/showcase-fr-channels-light.png" alt="Quatre canaux avec leurs niveaux, poids, protocoles et états des outils." width="100%">
  </picture>
</p>

La colonne **Endpoints** indique les protocoles. **Check protocols** envoie des requêtes réelles qui peuvent être facturées. Seuls les résultats positifs avec un code HTTP 2xx rejoignent le brouillon. Vérifiez-les avant d’enregistrer.

**Standalone tools** distingue la recherche web, Alpha Search, la génération et la retouche d’images. Pour chaque outil, Wivre consulte le dernier appel des sept derniers jours effectué depuis la dernière modification du canal. Aucune requête de test n’est envoyée. Un état non vérifié signale un manque de données. Un échec concerne uniquement l’appel en question. Les outils utilisés dans une conversation sont exclus.

## Comment Wivre choisit un canal

Wivre vérifie d’abord les autorisations, le modèle, les fonctionnalités et le quota. À disponibilité égale, il suit l’ordre **Preferred**, **Standard**, puis **Fallback**. La réutilisation se limite au niveau disponible le plus élevé. Pour les autres canaux, le plus petit numéro de priorité de l’association passe en premier. Le poids ne modifie pas le niveau.

À niveau et priorité identiques, **Adaptive** combine performances et poids, avec la valeur par défaut de 100 pour un poids de 0. **Failover** et **Model circuit breaker** privilégient les poids les plus élevés et placent 0 en dernier. Le second isole les échecs par canal et par modèle. **Round robin** alterne dans l’ordre des identifiants de canal, sans tenir compte du poids. Désactivez un canal pour en suspendre l’utilisation.

La stratégie définie sur la clé d’API prime sur celle du modèle cible. À défaut, Wivre applique celle du système. Des plafonds distincts limitent les nouvelles tentatives sur le même canal et les changements de canal.

**Quota reserve** se règle en pourcentage consommé. Avec un plafond de 80 % sur cinq heures, les requêtes concernées sont suspendues dès que le fournisseur signale une consommation de 80 %. Les comptes OAuth Codex et Claude Code acceptent aussi une période de sept jours. Chaque période configurée est vérifiée avant l’envoi. Si un seuil est atteint ou ne peut pas être vérifié, le canal est écarté pour cette requête. Les outils autorisés, les requêtes simultanées et les retards de comptabilisation peuvent ramener le solde sous les 20 %.

## Lire les indicateurs

Dans cet exemple, deux requêtes ont abouti et une a échoué. Seules les deux requêtes réussies ont fourni un relevé de 60 tokens chacune. On obtient **3 requêtes, 66,7 % de réussite, 2 relevés et 120 tokens**. Une requête peut donner lieu à plusieurs tentatives auprès des fournisseurs.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/showcase-fr-usage-dark.png">
    <img src="../assets/showcase-fr-usage-light.png" alt="Deux modèles ont consommé 60 tokens chacun. Un seul enregistrement est tarifé." width="100%">
  </picture>
</p>

Les totaux, la courbe et les classements portent par défaut sur les mêmes 30 derniers jours. Dépliez le nombre de requêtes pour voir la répartition par état. Sélectionnez les enregistrements, les tokens ou le coût connu pour changer d’indicateur dans la vue actuelle. Les filtres sont conservés quand vous passez de la courbe aux classements par canal, modèle, clé d’API ou utilisateur du système.

**Gateway usage** classe les requêtes par heure de début et la consommation par heure d’enregistrement. Vérifiez le fuseau horaire affiché autour de minuit. Les membres du projet figurent dans un panneau distinct. Les vues de performance et de comparaison des périodes précisent chacune leur périmètre.

**Model Price** · Le tarif saisi pour le canal prime, y compris s’il est nul. Wivre consulte ensuite la bibliothèque de modèles, puis les estimations intégrées. Si seuls certains relevés sont chiffrés, le montant indiqué est un sous-total. En l’absence de tarif, le coût est inconnu. Vérifiez la facture du fournisseur.

**Provider quotas** affiche le solde du compte lorsque le fournisseur permet de le consulter. Le plafond de dépenses de la clé de projet se règle séparément. Pour ajouter un fournisseur, consultez [Consulter le solde du fournisseur](quota.md).

**Navigation & workspace** · Les vues personnelle et d’équipe partagent les données et les droits. Chaque vue garde ses raccourcis. Retrouvez une fonction dans **All features** avant de l’épingler dans la barre latérale ou la barre d’outils.

---

← [Connecter un client](clients.md)　 · 　[Sauvegarde et restauration](operations.md) →

**[Wivre](../../README.fr-FR.md)**  /  [Guide de Wivre](index.md)  /  05

[English](../en/gateway.md) · [简体中文](../zh/gateway.md) · [日本語](../ja/gateway.md) · [한국어](../ko/gateway.md) · [Español](../es/gateway.md) · [繁體中文](../zh-TW/gateway.md) · **Français** · [Русский](../ru/gateway.md)

# Canaux, routage et consommation

Un **canal** regroupe l’adresse, les identifiants et les modèles du fournisseur. Un **projet** permet de délivrer des clés aux clients. Si le test du canal réussit mais que le client échoue, vérifiez d’abord le projet, les droits de la clé et l’identifiant du modèle.

## Ajouter ou modifier un canal

1. Dans **Fournisseurs**, sélectionnez le fournisseur et un mode d’authentification disponible. **Format d’API** définit le protocole. Pour OAuth, choisissez la connexion au compte correspondant. Importez `auth.json` uniquement depuis votre propre installation de confiance de Codex.

| | OAuth |
|---|---|
| OpenAI | Codex OAuth |
| Anthropic | Claude Code OAuth |
| Google | Gemini OAuth |
| xAI | Grok OAuth |

Sélectionnez le fournisseur en haut à gauche pour rechercher et changer de fournisseur dans l’éditeur. Appuyez sur Échap pour fermer la liste et continuer.

Menu des fournisseurs · [Ordinateur](../assets/zh-editor-providers-1320.png) · [Téléphone](../assets/zh-editor-providers-390.png)

2. Recherchez le fournisseur par son nom et vérifiez l’URL de base avant de charger les modèles. Les clés enregistrées sont masquées. Saisissez les nouvelles à raison d’une par ligne pour les ajouter à la liste. Vous pouvez annuler une suppression avant d’enregistrer. Le remplacement de toutes les clés demande confirmation. Si vous changez de destination, saisissez les identifiants correspondants.

3. Confirmez les modèles sélectionnés. Ajustez au besoin le routage, le transport ou les nouvelles tentatives. Enregistrez et consultez les tentatives de la première requête pour identifier le canal et le modèle utilisés. **Synchroniser** actualise immédiatement la liste enregistrée. Annuler la modification n’annule pas la synchronisation.

## Lire et modifier la liste des canaux

Le menu des colonnes permet de choisir les champs visibles et leur ordre. Double-cliquez sur le poids ou la note pour les modifier, ou sélectionnez le crayon. Si un autre administrateur a modifié le canal, rechargez sa fiche avant d’enregistrer.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/showcase-fr-channels-dark.png">
    <img src="../assets/showcase-fr-channels-light.png" alt="Quatre canaux avec leurs niveaux, poids, protocoles et états des outils." width="100%">
  </picture>
</p>

La colonne **Points d’accès** indique les protocoles. **Vérifier les protocoles** envoie des requêtes réelles qui peuvent être facturées. Seuls les résultats positifs avec un code HTTP 2xx rejoignent le brouillon. Vérifiez-les avant d’enregistrer.

Dans **Outils autonomes**, vérifiez séparément la recherche web, Alpha Search, la génération et la retouche d’images. Choisissez un modèle et vérifiez l’outil voulu. Chaque clic envoie une requête réelle au fournisseur enregistré et peut être facturé. Seul un résultat exploitable valide l’outil. Le modèle, l’heure et le résultat restent dans cet onglet jusqu’à la modification du canal. Le trafic courant ne change pas le statut.

Dans le menu du canal, ouvrez **Limite de débit → Vérifier la simultanéité par clé** et choisissez une clé enregistrée et un modèle de texte. Jusqu’à 7 requêtes courtes sont envoyées par lots de 1, 2 et 4. Elles peuvent être facturées. Si une seule clé est active et que le fournisseur indique un plafond, le champ vide est rempli. Sinon, vous pouvez appliquer la valeur observée. Le fournisseur peut mettre les requêtes en attente. Un code HTTP 429 seul ne permet pas de déduire le plafond. La limite enregistrée vaut pour tout le canal.

Dans **Tarif du modèle → Obtenir les tarifs du fournisseur**, consultez un modèle ou la liste filtrée. Wivre complète les tarifs manquants si l’ID correspond exactement et que le catalogue du fournisseur indique les tarifs d’entrée et de sortie. Pour une devise autre que l’USD, saisissez la valeur d’un dollar dans cette devise. Vérifiez les prix par million de tokens, puis enregistrez. Les tarifs personnalisés restent intacts. Sans tarif explicite, consultez la bibliothèque ou entrez un prix vérifié.

[Vérification des outils](../assets/channel-tool-observations.png) · [Limite de requêtes simultanées proposée](../assets/probe-concurrency.png) · [Tarifs des modèles](../assets/probe-prices.png)

## Comment Wivre choisit un canal

Wivre vérifie d’abord les autorisations, le modèle, les fonctionnalités et le quota. À disponibilité égale, il suit l’ordre **Prioritaire**, **Standard**, puis **Secours**. La réutilisation se limite au niveau disponible le plus élevé. Pour les autres canaux, le plus petit numéro de priorité de l’association passe en premier. Le poids ne modifie pas le niveau.

À niveau et priorité identiques, **Adaptatif** combine performances et poids, avec la valeur par défaut de 100 pour un poids de 0. **Basculement** et **Disjoncteur par modèle** privilégient les poids les plus élevés et placent 0 en dernier. Le second isole les échecs par canal et par modèle. **À tour de rôle** alterne dans l’ordre des identifiants de canal, sans tenir compte du poids. Désactivez un canal pour en suspendre l’utilisation.

La stratégie définie sur la clé d’API prime sur celle du modèle cible. À défaut, Wivre applique celle du système. Des plafonds distincts limitent les nouvelles tentatives sur le même canal et les changements de canal.

**Réserve de quota** se règle en pourcentage consommé. Avec un plafond de 80 % sur cinq heures, les requêtes concernées sont suspendues dès que le fournisseur signale une consommation de 80 %. Les comptes OAuth Codex et Claude Code acceptent aussi une période de sept jours. Chaque période configurée est vérifiée avant l’envoi. Si un seuil est atteint ou ne peut pas être vérifié, le canal est écarté pour cette requête. Les outils autorisés, les requêtes simultanées et les retards de comptabilisation peuvent ramener le solde sous les 20 %.

## Lire les indicateurs

Dans cet exemple, deux requêtes ont abouti et une a échoué. Seules les deux requêtes réussies ont fourni un relevé de 60 tokens chacune. On obtient **3 requêtes, 66,7 % de réussite, 2 relevés et 120 tokens**. Une requête peut donner lieu à plusieurs tentatives auprès des fournisseurs.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/showcase-fr-usage-dark.png">
    <img src="../assets/showcase-fr-usage-light.png" alt="Deux modèles ont consommé 60 tokens chacun. Un seul enregistrement est tarifé." width="100%">
  </picture>
</p>

Les totaux, la courbe et les classements portent par défaut sur les mêmes 30 derniers jours. Dépliez le nombre de requêtes pour voir la répartition par état. Sélectionnez les enregistrements, les tokens ou le coût connu pour changer d’indicateur dans la vue actuelle. Les filtres sont conservés quand vous passez de la courbe aux classements par canal, modèle, clé d’API ou utilisateur du système.

**Usage de la passerelle** classe les requêtes par heure de début et la consommation par heure d’enregistrement. Vérifiez le fuseau horaire affiché autour de minuit. Les membres du projet figurent dans un panneau distinct. Les vues de performance et de comparaison des périodes précisent chacune leur périmètre.

**Tarif du modèle** · Le tarif saisi pour le canal prime, y compris s’il est nul. Wivre consulte ensuite la bibliothèque de modèles, puis les estimations intégrées. Si seuls certains relevés sont chiffrés, le montant indiqué est un sous-total. En l’absence de tarif, le coût est inconnu. Vérifiez la facture du fournisseur.

**Quotas des fournisseurs** affiche le solde du compte lorsque le fournisseur permet de le consulter. Le plafond de dépenses de la clé de projet se règle séparément. Pour ajouter un fournisseur, consultez [Consulter le solde du fournisseur](quota.md).

**Navigation et espace de travail** · Les vues personnelle et d’équipe partagent les données et les droits. Chaque vue garde ses raccourcis. Retrouvez une fonction dans **Fonctions** avant de l’épingler dans la barre latérale ou la barre d’outils.

---

← [Connecter un client](clients.md)　 · 　[Sauvegarde et restauration](operations.md) →

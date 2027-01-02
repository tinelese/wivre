**[Wivre](README.md)**  /  [Guide de Wivre](index.md)  /  05

[English](../en/gateway.md) · [简体中文](../zh/gateway.md) · [日本語](../ja/gateway.md) · [한국어](../ko/gateway.md) · [Español](../es/gateway.md) · [繁體中文](../zh-TW/gateway.md) · **Français** · [Русский](../ru/gateway.md)

# Canaux, routage et consommation

Un **canal** regroupe l’adresse, les identifiants et les modèles du fournisseur. Un **projet** permet de délivrer des clés aux clients. Si le test du canal réussit mais que le client échoue, vérifiez d’abord le projet, les droits de la clé et l’identifiant du modèle.

## Ajouter ou modifier un canal

1. Créez un canal dans **Fournisseurs**. Parcourez les API, les passerelles, les connexions par compte et les préréglages d’extensions par catégorie ou recherchez un nom, un alias ou un domaine. Pour New API ou Sub2API, choisissez **Passerelle personnalisée** et saisissez son URL de base. **Format d’API** définit le protocole. Pour OAuth, choisissez la connexion au compte correspondant. Importez `auth.json` uniquement depuis votre propre installation de confiance de Codex.

| | OAuth |
|---|---|
| OpenAI | Codex OAuth |
| Anthropic | Claude Code OAuth |
| Google | Gemini OAuth |
| xAI | Grok OAuth |

Lors de la modification ou de la copie, ouvrez le menu en haut à gauche pour rechercher et changer de fournisseur dans l’éditeur. Échap ferme la liste et conserve le brouillon. Les comptes déjà autorisés gardent leur fournisseur.

[Premier canal · ordinateur](../assets/channel-first-1440.png) · [Mobile](../assets/channel-first-320.png)

[Fournisseurs sur ordinateur](../assets/zh-editor-directory-1320.png) · [Catalogue sur mobile](../assets/zh-editor-directory-390.png) · [Passerelle personnalisée](../assets/zh-editor-gateway.png)

Menu des fournisseurs · [Ordinateur](../assets/zh-editor-providers-1320.png) · [Téléphone](../assets/zh-editor-providers-390.png)

2. Vérifiez la destination avant de charger les modèles. Les clés enregistrées sont masquées. Saisissez les nouvelles à raison d’une par ligne pour les ajouter à la liste. Vous pouvez annuler une suppression avant d’enregistrer. Le remplacement de toutes les clés demande confirmation. Si vous changez de destination, saisissez les identifiants correspondants. Dans **Accès**, choisissez la connexion directe, le proxy d’environnement ou un proxy personnalisé avant de charger les modèles. La requête utilise le brouillon. Si le proxy change pour une adresse HTTP en clair, saisissez une nouvelle clé ou utilisez HTTPS.

3. Vous pouvez coller plusieurs identifiants de modèles séparés par des virgules ou des retours à la ligne. Confirmez les modèles sélectionnés. Ajustez au besoin le routage, le transport ou les nouvelles tentatives. Enregistrez et consultez les tentatives de la première requête pour identifier le canal et le modèle utilisés. **Synchroniser** actualise immédiatement la liste enregistrée. Annuler la modification n’annule pas la synchronisation.

4. Consultez l’affinité de session et réglez le niveau, le poids et les limites dans **Routage**. Définissez les alias et les conversions dans **Modèles**. Choisissez WebSocket dans **Accès** pour les canaux Responses compatibles et réglez les délais dans **Réseau**. Dans **Tests**, choisissez **Enregistrer et ouvrir les tests** pour laisser le canal désactivé. Lancez les vérifications voulues avant de l’activer.

[Routage et limites](../assets/editor-flow-routing.png) · [Règles des modèles](../assets/editor-flow-models.png) · [Vérification](../assets/editor-flow-checks.png)

## Importer des canaux

Ouvrez **Canaux → Import groupé**. Sur téléphone, utilisez le bouton en bas lors de la première configuration ou ouvrez **Plus**. Le modèle `.wivchannels` en clair contient uniquement les paramètres. En CSV, séparez les modèles par `|` et laissez la colonne des clés vide si vous partagez le fichier.

Dans le navigateur, téléchargez le modèle et sélectionnez un fichier UTF-8 ou collez les données. Dans l’application Android, copiez le modèle et collez le texte rempli. Chaque import accepte jusqu’à 1 000 canaux et 5 Mio.

Pour transférer les identifiants, choisissez le fichier `.wivchannels` chiffré et entrez le code conservé séparément. Seul le propriétaire peut le faire via HTTPS ou en local. L’aperçu regroupe les canaux par état et masque les clés d’API et les jetons OAuth. Vérifiez chaque destination et confirmez l’activation uniquement si les canaux actifs peuvent recevoir du trafic immédiatement.

L’import chiffré préserve les états actif, inactif et archivé. Un doublon, même dans les archives, bloque tout le fichier. L’import en clair conserve les archives et désactive les autres canaux. Après une interruption, vérifiez la liste avant de réessayer. Protégez la sauvegarde initiale. Si les deux instances renouvellent la même session OAuth, reconnectez-vous sur la cible si nécessaire.

[Aperçu de l’importation](../assets/channel-import.png) · [Import chiffré par état](../assets/channel-transfer.png)

## Lire et modifier la liste des canaux

Le menu des colonnes permet de choisir les champs visibles et leur ordre. Double-cliquez sur le poids ou la note pour les modifier, ou sélectionnez le crayon. Si un autre administrateur a modifié le canal, rechargez sa fiche avant d’enregistrer.

Si tous les canaux sont archivés, **Voir les canaux archivés** ouvre le filtre sans réactiver de canal.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/showcase-fr-channels-dark.png">
    <img src="../assets/showcase-fr-channels-light.png" alt="Quatre canaux avec leurs niveaux, poids, protocoles et états des outils." width="100%">
  </picture>
</p>

**Lancer une vérification** · Avec les droits de lecture et de modification, vous pouvez tester un canal enregistré, actif ou désactivé. Les canaux archivés sont exclus. Un seul test peut être en cours par canal. Si vous fermez le panneau, le test continue dans le même onglet. Gardez cet onglet ouvert et rouvrez le panneau pour suivre ou annuler le test. Les requêtes envoyées peuvent être facturées.

**Protocoles et outils** · Choisissez un modèle et vérifiez un outil ou tous les outils visibles. Dépliez la liste pour voir les outils en plus des quatre principaux. Le test combiné de l’éditeur ou des **Points d’accès** envoie jusqu’à trois requêtes de protocole et onze requêtes d’outils. Vérifiez le nombre avant de lancer le test. Ajoutez au brouillon les protocoles validés par HTTP 2xx et les outils vérifiés, puis enregistrez. La vidéo exige une confirmation séparée. L’acceptation indique uniquement la réception de la tâche de 4 secondes en 1280×720. Elle peut être facturée même après fermeture du panneau.

**Requêtes simultanées par clé** · Choisissez une clé enregistrée et un modèle de texte. Envoyez de 1 à 10 requêtes courtes en une fois (5 par défaut), sans nouvelle tentative automatique. Comparez les réussites, le pic de requêtes en cours et le pic en attente du premier octet. Le fournisseur peut mettre les requêtes en file d’attente. Un HTTP 429 ne détermine pas le plafond. Avec une seule clé active, le plafond déclaré peut remplir le champ vide. L’enregistrement s’applique à tout le canal.

**Vérifier le coût** · Suspendez les autres usages de la clé et choisissez la source de facturation. Une courte requête peut être facturée. New API compare l’identifiant et le modèle au journal. Sub2API estime l’écart uniquement pour une seule nouvelle requête, si le nombre de jetons concorde et si l’écart se stabilise. En cas de doute, le coût reste inconnu. Un seul montant ne donne pas les deux tarifs d’entrée et de sortie.

Dans le menu du canal, ouvrez **Tarif du modèle → Les liens automatiques → Obtenir les tarifs du fournisseur** pour un modèle ou la liste filtrée. Wivre consulte à la demande les tarifs publics de New API ou la place de marché des modèles Sub2API du canal enregistré. Si celle-ci est désactivée ou si un modèle manque, la liste des modèles du fournisseur peut encore fournir un tarif explicite. Wivre complète le brouillon uniquement si l’ID correspond exactement et si les tarifs d’entrée et de sortie en USD sont disponibles. Les tarifs personnalisés sont conservés.

Si les prix diffèrent, choisissez le groupe de facturation de la clé et relancez la recherche. Les tarifs horaires, par paliers ou encore contradictoires restent vides. Sans offre, choisissez la référence de la bibliothèque ou saisissez un tarif vérifié. Avant d’enregistrer, vérifiez les remises privées, le taux de change pour un dollar et les tarifs par million de jetons.

[Vérification des outils](../assets/channel-tool-observations.png) · [Limite de requêtes simultanées proposée](../assets/probe-concurrency.png) · [Tarifs des modèles](../assets/probe-prices.png)

[Vérification sur mobile](../assets/channel-tools-320.png) · [Catalogue de modèles désactivé](../assets/probe-plaza-disabled.png)

[Coût d’une requête](../assets/probe-charge.png) · [Tarifs de groupe](../assets/price-groups-ambiguous.png) · [Requêtes simultanées sur mobile](../assets/probe-concurrency-320.png) · [Coût sur mobile](../assets/probe-charge-320.png)

## Comment Wivre choisit un canal

Dans la liste des canaux, ouvrez **Outils → Équilibrage de la charge du système**. Sur mobile, passez par **Plus**. La boîte de dialogue affiche la stratégie par défaut et l’option de réutilisation du canal précédent. Vous pouvez enregistrer si vous avez le droit de modifier les paramètres système. Annuler ne change aucun réglage. La liste conserve ses filtres et sa page.

[Équilibrage sur ordinateur](../assets/channel-routing-1440.png) · [Équilibrage sur mobile](../assets/channel-routing-320.png)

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

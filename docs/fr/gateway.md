**[Wivre](../../README.fr-FR.md)**  /  [Guide de Wivre](index.md)  /  05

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

[Fournisseurs sur ordinateur](../assets/zh-editor-directory-1320.png) · [Catalogue sur mobile](../assets/zh-editor-directory-390.png) · [Passerelle personnalisée](../assets/zh-editor-gateway.png)

Menu des fournisseurs · [Ordinateur](../assets/zh-editor-providers-1320.png) · [Téléphone](../assets/zh-editor-providers-390.png)

2. Vérifiez la destination avant de charger les modèles. Les clés enregistrées sont masquées. Saisissez les nouvelles à raison d’une par ligne pour les ajouter à la liste. Vous pouvez annuler une suppression avant d’enregistrer. Le remplacement de toutes les clés demande confirmation. Si vous changez de destination, saisissez les identifiants correspondants.

3. Vous pouvez coller plusieurs identifiants de modèles séparés par des virgules ou des retours à la ligne. Confirmez les modèles sélectionnés. Ajustez au besoin le routage, le transport ou les nouvelles tentatives. Enregistrez et consultez les tentatives de la première requête pour identifier le canal et le modèle utilisés. **Synchroniser** actualise immédiatement la liste enregistrée. Annuler la modification n’annule pas la synchronisation.

## Importer des canaux

Dans la liste des canaux, ouvrez **Import groupé**, sous **Plus** sur mobile. Commencez par le modèle `.wivchannels` de Wivre. Ce format refuse les identifiants d’accès. Si vous avez déjà un CSV, passez au modèle CSV. Séparez les modèles par `|` et laissez la colonne de la clé vide pour la renseigner plus tard.

Dans le navigateur, téléchargez le modèle et sélectionnez un fichier UTF-8 ou collez les données. Dans l’application Android, copiez le modèle et collez le texte rempli. Chaque import accepte jusqu’à 1 000 canaux et 5 Mio.

Pour migrer depuis AxonHub, le propriétaire installe [l’extension d’export](../../plugins/migration/axonhub-channels/README.md) sur **l’instance AxonHub d’origine**, lui accorde `read_channels` et l’active. Dans **Export to Wivre**, vérifiez et sélectionnez les canaux, puis téléchargez le fichier `.wivchannels`. Seuls les paramètres non sensibles, comme les URL, les modèles, les étiquettes et les poids, sont transférés. Les identifiants d’accès, le routage, la facturation et les journaux sont exclus. Le fichier est en clair. Vérifiez les noms et les adresses internes avant de le partager.

Dans l’aperçu, corrigez les doublons de noms, y compris ceux des canaux archivés, puis vérifiez chaque destination avant de saisir les clés. L’import crée uniquement de nouveaux canaux, tous **désactivés** quel que soit leur état d’origine. En cas d’interruption, vérifiez les canaux déjà créés avant de réessayer. Configurez l’authentification et testez chaque canal avant de l’activer.

[Aperçu de l’importation](../assets/channel-import.png)

## Lire et modifier la liste des canaux

Le menu des colonnes permet de choisir les champs visibles et leur ordre. Double-cliquez sur le poids ou la note pour les modifier, ou sélectionnez le crayon. Si un autre administrateur a modifié le canal, rechargez sa fiche avant d’enregistrer.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/showcase-fr-channels-dark.png">
    <img src="../assets/showcase-fr-channels-light.png" alt="Quatre canaux avec leurs niveaux, poids, protocoles et états des outils." width="100%">
  </picture>
</p>

La colonne **Points d’accès** indique les protocoles. **Vérifier les protocoles** envoie des requêtes réelles qui peuvent être facturées. Seuls les résultats positifs avec un code HTTP 2xx rejoignent le brouillon. Vérifiez-les avant d’enregistrer.

La vérification nécessite un canal actif et les droits de lecture et de modification des canaux. Dans **Outils autonomes**, sélectionnez un modèle et cliquez sur **Tout vérifier**. Wivre vérifie successivement les outils autorisés de recherche sur le Web, Alpha Search, génération et retouche d’images, avec un maximum de quatre requêtes réelles. L’annulation, le changement de modèle ou la fermeture du panneau interrompt les envois restants. **Les requêtes déjà envoyées peuvent être facturées.** Seul un résultat exploitable valide l’outil. Cet onglet conserve les résultats par modèle jusqu’à la modification du canal. Une nouvelle vérification remplace ceux du modèle choisi. Le trafic courant ne modifie pas leur statut.

Dans le menu du canal, ouvrez **Limite de débit → Vérifier la simultanéité par clé** et choisissez une clé enregistrée et un modèle de texte. Jusqu’à 7 requêtes courtes sont envoyées par lots de 1, 2 et 4. Elles peuvent être facturées. Si une seule clé est active et que le fournisseur indique un plafond, le champ vide est rempli. Sinon, vous pouvez appliquer la valeur observée. Le fournisseur peut mettre les requêtes en attente. Un code HTTP 429 seul ne permet pas de déduire le plafond. La limite enregistrée vaut pour tout le canal.

Dans le menu du canal, ouvrez **Tarif du modèle → Les liens automatiques → Obtenir les tarifs du fournisseur** pour un modèle ou la liste filtrée. Wivre consulte à la demande les tarifs publics de New API ou la place de marché des modèles Sub2API du canal enregistré. Si celle-ci est désactivée ou si un modèle manque, la liste des modèles du fournisseur peut encore fournir un tarif explicite. Wivre complète le brouillon uniquement si l’ID correspond exactement et si les tarifs d’entrée et de sortie en USD sont disponibles. Les tarifs personnalisés sont conservés.

Wivre ignore les modèles dont les tarifs varient selon le groupe, l’heure ou le palier. Sans tarif exploitable, utilisez une référence de la bibliothèque ou saisissez le tarif confirmé pour votre groupe. Pour une autre devise, indiquez la valeur d’un dollar américain. Vérifiez la source, les remises et les prix par million de tokens avant d’enregistrer.

[Vérification des outils](../assets/channel-tool-observations.png) · [Limite de requêtes simultanées proposée](../assets/probe-concurrency.png) · [Tarifs des modèles](../assets/probe-prices.png)

[Vérification sur mobile](../assets/channel-tools-320.png) · [Catalogue de modèles désactivé](../assets/probe-plaza-disabled.png)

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

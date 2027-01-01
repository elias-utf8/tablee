<p align="center">
  <img src="docs/logo.svg" width="88" alt="Logo de Tablée : une table vue de dessus, entourée de chaises">
</p>

<h1 align="center">Tablée</h1>

<p align="center">
  Place les invités d'un repas autour d'une ou plusieurs tables, pour que les voisins s'entendent.<br>
  Application web en français, sans compte ni serveur : les données restent dans le navigateur.
</p>

![Trois tables et vingt convives. Un trait relie chaque paire de voisins, avec sa note d'entente ; le seul trait rouge signale une entente difficile, à −0,4.](docs/captures/plan.png)

## Ce que fait Tablée

- **Décrire les invités** : âge, intérêts, tempérament, besoins pratiques (entendre, circuler, rester près de la cuisine). Tout est facultatif sauf le nom.
- **Décrire les relations** : couple, famille, amis, collègues, entente, conflit. Les liens de parenté manquants sont déduits de ceux que vous saisissez.
- **Composer la salle** : tables rectangulaires, carrées ou rondes, séparées ou collées, à déplacer sur le plan.
- **Imposer des règles** : réserver une place, réunir ou séparer deux personnes, choisir une table, éviter un bout de table. Si des règles se contredisent, l'application montre lesquelles.
- **Comprendre le résultat** : jusqu'à trois plans avec leur score, une note par paire, et les raisons de chaque note.

Un clic sur un invité montre ses voisins, mais aussi les personnes en face et en diagonale, avec la part de chacune dans le calcul.

![Claire est sélectionnée : des traits la relient à ses deux voisins, à Philippe en face d'elle et aux convives en diagonale. Sa fiche, à droite, détaille chaque note.](docs/captures/invite.png)

L'application s'utilise aussi sur téléphone et en mode sombre.

<p align="center">
  <img src="docs/captures/sombre.png" width="74%" alt="Le même plan en mode sombre">
  <img src="docs/captures/telephone.png" width="21%" alt="Deux des trois tables sur un écran de téléphone">
</p>

## Essayer

L'application est en ligne : **<https://elias-utf8.github.io/tablee/>**

Pour la lancer chez vous, il faut [Node.js](https://nodejs.org/) 22.18 ou plus récent (version paire). À la racine du dépôt :

```sh
npm install
npm run dev
```

Ouvrez l'adresse affichée. Pour retrouver le repas des captures, cliquez sur « Importer une sauvegarde » et choisissez [`docs/exemple.json`](docs/exemple.json).

## Usage

1. **Saisissez les prénoms**, un par ligne ou en collant une liste. Un premier plan apparaît.
2. **Complétez les fiches** en cliquant sur les invités, puis ajoutez leurs relations.
3. **Ajoutez des tables** avec « + Table ». Glissez-les pour les déplacer ; deux tables proches se collent.
4. **Comparez les plans**, et utilisez « Garder à cette place » pour fixer ce qui vous convient.
5. **Exportez** : image SVG, impression, ou sauvegarde complète à réimporter plus tard.

« Critères de placement » règle l'importance de chaque critère. Annuler et rétablir : <kbd>Ctrl</kbd>+<kbd>Z</kbd> et <kbd>Ctrl</kbd>+<kbd>Maj</kbd>+<kbd>Z</kbd>.

## Comment le plan est calculé

Trouver le meilleur plan est une variante du [problème d'affectation quadratique](https://fr.wikipedia.org/wiki/Probl%C3%A8me_d%27affectation_quadratique) : on connaît l'entente $`A_{ij}`$ entre les invités $`i`$ et $`j`$, la facilité $`w_{st}`$ à se parler entre les places $`s`$ et $`t`$, et on cherche l'affectation $`\pi`$ (l'invité $`i`$ s'assoit à la place $`\pi(i)`$) qui fait coïncider les deux au mieux.

### 1. L'entente entre deux invités

**Les points communs.** Chaque critère $`k`$ renseigné chez les deux personnes donne une valeur $`v_k`$ entre −1 et +1. Leur moyenne pondérée est la compatibilité :

```math
C_{ij} = \frac{\sum_k \omega_k \, v_k}{\sum_k \omega_k}
```

Un critère absent d'une des deux fiches est ignoré. Si aucun n'est utilisable, $`C_{ij} = 0`$.

| Critère | Valeur $`v_k`$ | Poids $`\omega_k`$ par défaut |
|---|---|---|
| Intérêts | nombre d'intérêts communs ÷ taille de la plus courte des deux listes | 3 |
| Tempérament | $`-1 + 2(x + y) - 3xy`$, où $`x`$ et $`y`$ vont de 0 (réservé) à 1 (extraverti) | 2 |
| Âge | $`1 - 2\min(\text{écart} / 40,\ 1)`$ | 2 |
| Politique | même bord : 1 ; un cran d'écart : 0 ; bords opposés : −1 | 2 × $`\sqrt{\text{produit des intensités}}`$ |
| Métier | même domaine : 1 ; sinon 0 | 1 |
| Milieu social | $`1 - \text{écart} / 2`$, sur une échelle de 1 à 5 | 0,5 |
| Alternance des sexes, si activée | sexes différents : 1 ; identiques : −1 | 0,5 |

La formule du tempérament vaut −1 pour deux personnes très réservées, 0 pour deux très extraverties et +1 pour une de chaque. Si les deux fiches indiquent des langues mais aucune en commun, $`C_{ij} = -1`$, quels que soient les autres critères.

**La relation.** Elle a une proximité $`p`$ (de 0 à 1), une qualité $`q`$ (de −1 à 1), un conflit $`c`$ et une envie de rapprocher $`r`$ (de 0 à 1) :

```math
A_{ij} = \left[\, \alpha \, C_{ij} + p\,q - c + r \,\right]_{-1}^{+1}
```

Les crochets signifient que le résultat est ramené entre −1 et +1. Le facteur $`\alpha`$ est la part laissée aux points communs :

- en général, $`\alpha = 1 - p`$ : plus deux personnes sont proches, plus leur relation compte à la place de leurs fiches ;
- si $`q > 0`$ et $`C_{ij} > 0`$, $`\alpha = 1 - p\,q`$ : une bonne relation ne fait jamais baisser la note.

Le conflit est soustrait à part, pour qu'une faible proximité ne l'efface pas.

### 2. Le poids des places

Deux voisins ont un poids $`w_{st} = 1`$. Pour les autres places, le poids diminue avec la distance $`d`$ entre les bords de table devant les convives, par interpolation linéaire entre ces points :

| Distance | Poids $`w_{st}`$ | Sur une table rectangulaire de 90 cm de large |
|---|---|---|
| 0,60 m ou moins | 1 | À côté |
| 0,90 m | 0,7 | En face |
| 1,08 m | 0,4 | En diagonale |
| 1,80 m ou plus | 0 | Trop loin pour se parler |

Le poids est nul entre deux tables qui ne sont pas collées, et entre deux personnes du même côté qui ne sont pas voisines.

### 3. Le score d'un plan

La satisfaction d'un invité additionne ses ententes, pondérées par les places, et retire ses besoins pratiques non satisfaits :

```math
u_i = \sum_{j \neq i} w_{\pi(i)\pi(j)} \, A_{ij} - b_i \qquad b_i = 0{,}5 \sum_{\text{besoins } m} \left(1 - f_m(\pi(i))\right)
```

où $`f_m(s)`$, entre 0 et 1, dit à quel point la place $`s`$ répond au besoin $`m`$. Un besoin auquel aucune place ne répond n'est pas compté. Le score du plan est :

```math
S(\pi) = \underbrace{\sum_{i < j} w_{\pi(i)\pi(j)} \, A_{ij} - \sum_i b_i}_{\text{entente générale}} + \lambda \, \underbrace{\min_i u_i}_{\text{invité le moins bien placé}}
```

Le second terme évite de sacrifier une personne au profit de la moyenne. Par défaut, $`\lambda = 1`$ ; avec $`\lambda = 0`$, seul le total compterait.

Les règles (place réservée, personnes à réunir ou à séparer…) ne rapportent pas de points : un plan qui en enfreint une est refusé.

### 4. La recherche du meilleur plan

Pour $`g`$ invités et $`n`$ places, il existe $`n! / (n - g)!`$ plans : 3,6 millions pour 10 invités et 10 places, déjà 2,4 × 10¹⁸ pour 20.

**Recherche exhaustive**, jusqu'à 10 invités et $`10!`$ plans : tous les plans valides sont examinés, en sautant une partie de ceux qui sont équivalents par symétrie de la table. Le meilleur plan est garanti.

**Recuit simulé**, au-delà (beaucoup d'invités, ou des places libres qui multiplient les possibilités). On part d'un plan valide, puis on propose d'échanger deux occupants au hasard, une place libre comptant comme un occupant. Si le score varie de $`\Delta`$, l'échange est accepté avec la probabilité :

```math
P = \min\left(1,\ e^{\Delta / T}\right)
```

Une amélioration est donc toujours acceptée, et une dégradation l'est parfois, ce qui permet de sortir d'un optimum local. La température $`T`$ baisse géométriquement de 2 à 0,01 : la recherche explore d'abord, puis se fige. Enfreindre une règle est toléré en chemin, avec une pénalité de $`3(1 + \lambda)`$ par infraction dans $`\Delta`$, mais un tel plan n'est jamais retenu.

La descente compte 100 000 étapes et recommence 10 fois. Tous les échanges possibles autour des meilleurs plans sont enfin testés, jusqu'à ce qu'aucun ne les améliore. Le résultat est en général très bon, sans garantie d'être le meilleur.

## Développement

Preact, TypeScript et Vite ; tests avec Vitest. Le calcul tourne dans un *web worker*.

| Commande | Effet |
|---|---|
| `npm run dev` | Serveur de développement |
| `npm run build` | Vérifie les types et construit le site dans `dist/` |
| `npm run preview` | Sert le site construit |
| `npm test` | Tests |
| `npm run bench` | Durée et qualité du calcul |

`dist/` se dépose sur n'importe quel hébergement de fichiers, dans n'importe quel dossier.

<details>
<summary>Organisation du code</summary>

| Dossier | Contenu |
|---|---|
| `src/*.ts` | Calcul, sans interface : tables, ententes, parenté, recherche du meilleur plan |
| `src/state/` | Données, historique, enregistrement ([contrat](src/state/README.md)) |
| `src/ui/kit/`, `src/ui/plan/` | Composants ([guide](src/ui/kit/README.md)) et dessin du plan |
| `src/ui/` (autres dossiers) | Écrans et panneaux |
| `src/styles/` | Styles ; couleurs et espaces dans `tokens.css` |
| `tests/`, `bench/` | Tests et mesures du calcul |
| `e2e/` | Parcours dans un vrai navigateur (mode d'emploi en tête de `e2e/lib.mjs`) ; `captures.mjs` refait les images de cette page |

En développement, `/gallery.html` montre les composants et `/panels.html` les panneaux. Ces pages sont absentes du site construit.

Les données sont enregistrées sous la clé `seat-m`, nom d'origine du projet : ne pas la changer sans reprendre les données existantes.

</details>

Licences des logiciels utilisés : [`public/licences.txt`](public/licences.txt).

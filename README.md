# Plein rentable (projet 7846)

La station la moins chère au litre n'est pas forcément la plus rentable : il faut
compter le carburant brûlé pour y aller.

## Calcul

    carburant en plus = km ajoutés × consommation (L/100 km) / 100
    coût réel         = prix au litre × (litres à mettre + carburant en plus)
    coût du temps     = minutes ajoutées × valeur d'une heure / 60   (facultatif)
    gain              = (coût + temps) de la référence − (coût + temps) de la station

- Autour de moi : les km ajoutés sont l'aller-retour.
- Sur mon trajet : seul le détour compte.
- Référence : la station qui ajoute le moins de route.
- Seuil : le nombre de litres à partir duquel une station bat la référence.
- Réservoir : les litres à mettre viennent de la jauge, et les stations hors de
  portée sont écartées.

## Long trajet : plan de pleins

L'application indique où s'arrêter et combien mettre à chaque arrêt, pour le coût
d'achat le plus bas :

- le détour de chaque station est compté en carburant (et en temps s'il a une valeur,
  avec 5 minutes à la pompe) ;
- une réserve n'est jamais entamée : un dixième du réservoir, au moins 3 L (au plus
  un tiers du réservoir). Si tu pars déjà bas, la première station peut être
  rejointe sur la réserve ;
- un arrêt n'est ajouté que s'il fait gagner au moins 1 € ; 5 L minimum par arrêt ;
- les arrêts retenus sont ensuite vérifiés sur la route réelle, et le plan recalculé.

Les niveaux sont calculés au demi-litre, consommation arrondie vers le haut.

## Sans autoroute

La case « Sans autoroute », mémorisée sur l'appareil, s'applique aux trois recherches :

- les itinéraires et les détours sont calculés en interdisant les autoroutes à l'IGN ;
- les stations des aires d'autoroute sont écartées ;
- les liens Google Maps demandent aussi de les éviter (pas les liens Waze).

Si le service d'itinéraire emprunte tout de même une autoroute sur au moins 1 km, son
numéro est affiché. Les péages hors autoroute ne sont pas évités.

## Consommation selon la route

La consommation saisie (ou mesurée) est celle d'un trajet mixte. Elle est ajustée à la
vitesse moyenne de chaque trajet calculé : plus élevée en ville (arrêts, démarrages)
et à vitesse d'autoroute, plus basse sur route fluide. L'écart entre 110 et 130 km/h
(environ 15 à 20 % selon l'ADEME) sert de repère. Ce sont des ordres de grandeur,
pas une mesure :

| Vitesse moyenne | 15 | 30 | 50 | 70 | 90 | 110 | 130 km/h |
| --------------- | -- | -- | -- | -- | -- | --- | -------- |
| Coefficient     | 1,35 | 1,15 | 0,98 | 0,92 | 0,97 | 1,08 | 1,26 |

Le détour de chaque station est compté avec ce coefficient (aller, retour et trajet
direct mesurés séparément), et le plan de pleins utilise la consommation de l'ensemble
du trajet.

## Détail du calcul

Sous chaque station, « Pourquoi cette station ? » montre le plein, le carburant du
détour, le temps, le coût réel, la référence, et de combien le prix de la station peut
monter avant que le gain disparaisse.

## Prix douteux

Le prix est signalé quand il est relevé depuis 3 jours (« a pu changer ») ou 7 jours
et plus (« à vérifier »). Un prix inférieur de plus de 20 % à la médiane des stations
de la zone (au moins 5 stations) est aussi signalé : c'est souvent une erreur de
saisie. La station reste proposée, avec l'avertissement. Au-delà de 30 jours, le prix
est écarté.

## Autoroute ou pas

Pour « Sur ma route » et « Long trajet », le bouton « Comparer avec et sans
autoroute » donne distance, durée, kilomètres d'autoroute, carburant, péage, temps (si
tu lui donnes une valeur) et total pour les deux itinéraires.

- Aucune source gratuite ne donne les tarifs de péage par trajet : le péage est une
  **estimation** au kilomètre d'autoroute (9 € pour 100 km par défaut, réglable et
  mémorisé). Certaines autoroutes sont gratuites ; d'autres coûtent plus cher.
- Les kilomètres d'autoroute viennent des étapes de l'itinéraire IGN.
- Si le calcul « sans autoroute » passe quand même par une autoroute, c'est signalé.

## Horaires et automates 24/24

Une station fermée à l'heure où tu y arrives (en partant maintenant) n'est jamais
proposée ; leur nombre est indiqué.

- Une station avec automate 24/24 est toujours considérée ouverte.
- Sinon, ses horaires du jour sont comparés à l'heure d'arrivée, en heure de Paris :
  elle doit rester ouverte au moins 5 minutes après.
- Sans horaires publiés, la station reste proposée, marquée « Horaires non
  communiqués » : mieux vaut vérifier.
- Les jours fériés et les fermetures exceptionnelles ne sont pas pris en compte.
- Plan de pleins : l'heure de passage ne compte pas les pauses.

## Enseignes

Le nom (Leclerc, TotalEnergies…) vient d'OpenStreetMap, dont les stations portent
l'identifiant du flux des prix. Le serveur télécharge toute la table en une requête
(API Overpass), la garde dans `backend/.cache/` et la renouvelle chaque semaine.
Si le service ne répond pas, la recherche fonctionne sans les noms (nouvel essai une
heure plus tard). Une station absente d'OpenStreetMap s'affiche par son adresse.

Données © les contributeurs [OpenStreetMap](https://www.openstreetmap.org/copyright),
sous licence ODbL.

## Google Maps ou Waze

Le choix est mémorisé sur l'appareil. Un lien Waze ne désigne qu'un seul lieu :

- sur un trajet, il mène à la station, puis il faut relancer la destination ;
- pour un plan, les arrêts s'ouvrent un par un ;
- « Sans autoroute » doit aussi être réglé dans Waze.

## Ruptures

Une station en rupture temporaire du carburant cherché est écartée du classement et
signalée à part (liste et carte). Les ruptures définitives, ou « temporaires » depuis
plus de 90 jours, sont ignorées sans être signalées.

## Ma voiture

- « Trouver ma voiture » interroge le catalogue Car Labelling de l'ADEME (voitures
  vendues neuves) et propose carburant et consommation officielle (WLTP).
- La vraie consommation se mesure de plein à plein : elle remplace la valeur
  officielle, moyennée sur les 10 dernières mesures.
- La taille du réservoir reste à saisir.

## Structure

| Dossier    | Contenu                              |
| ---------- | ------------------------------------ |
| `web/`     | React + Vite + TypeScript, en PWA    |
| `backend/` | Express + TypeScript + Zod           |

## Démarrer

Node.js 22.19 ou plus récent (Node 22, 24 ou 26+).

    npm install
    npm run dev:backend   # terminal 1, http://127.0.0.1:3000
    npm run dev:web       # terminal 2, http://localhost:5173

Vérifications : `npm run lint`, `npm run typecheck`, `npm run test:coverage`,
`npm run build`, `npm run audit`, et `npm run test:e2e` (Google Chrome installé ;
ports 3000 et 4173 libres).

## Intégration continue

| Workflow      | Quand                       | Contrôles                                                           |
| ------------- | --------------------------- | ------------------------------------------------------------------- |
| `CI`          | push, pull request, lundi   | audit et signatures npm, lint, types, tests avec seuils de couverture, build (Node 22, 24, 26), tests dans Chrome, format des commits |
| `Security`    | push, pull request, lundi   | CodeQL (code et workflows), zizmor, nouvelles dépendances (pull request) |
| `Public APIs` | à la main, lundi            | les vrais services répondent dans le format attendu                 |

Les actions sont épinglées à un commit précis et chaque tâche n'a que les droits
nécessaires. Les tests dans Chrome utilisent de faux services : rien ne sort de la
machine.

## Tester sur le téléphone

La géolocalisation et l'installation de la PWA demandent le HTTPS.

1. Lancer `npm run dev:backend`, puis `npm run dev:phone`. Au premier lancement,
   `mkcert` est téléchargé et peut demander les droits administrateur.
2. Envoyer sur le téléphone le fichier `rootCA.pem` du dossier
   `~/.vite-plugin-mkcert` et l'installer comme certificat d'autorité.
   Sur iPhone, activer ensuite la confiance totale dans
   Réglages > Général > Informations > Réglages des certificats.
3. Sur le même Wi-Fi, ouvrir l'adresse « Network » affichée, en `https://`.

Ne jamais partager `rootCA-key.pem`. Utiliser ce mode seulement sur un réseau de
confiance, et retirer le certificat du téléphone après le développement.

## Installer l'application

L'installation n'est pas possible avec `dev:phone` : il faut la version construite.

1. `npm run dev:backend`, puis `npm run app:phone` (certificat installé, voir
   ci-dessus).
2. Ouvrir l'adresse « Network » (port 4173) sur le téléphone.
3. Android : bouton « Installer l'application ». iPhone (Safari) : Partager, puis
   « Sur l'écran d'accueil ».

Tant que l'application n'est pas hébergée, elle ne fonctionne que si le PC est
allumé, les deux serveurs lancés, sur le même Wi-Fi et avec la même adresse IP.

## API

| Route               | Corps (JSON)                                                    |
| ------------------- | --------------------------------------------------------------- |
| `POST /api/nearby`  | position, plein, `radiusKm` (1 à 30)                            |
| `POST /api/route`   | position, plein, `destination`, `corridorKm` (1 à 10)           |
| `POST /api/plan`    | position, véhicule, `destination`, `corridorKm` (1 à 10)        |
| `POST /api/vehicles`| `query` (marque et modèle)                                      |
| `POST /api/compare` | position, `destination`, `consumption`, `pricePerLiter`, option `tollPer100Km` |
| `POST /api/geocode` | `query` (adresse)                                               |

Les recherches de stations renvoient `unusuallyLow` (prix très bas), `brand` (ou `null`) et `closedCount`, et chaque station
proposée son état à l'arrivée (`opening`).

Limites par minute et par appareil : 20 recherches de stations, plans ou comparaisons (par route),
30 recherches de voitures, 60 suggestions d'adresses, 120 requêtes au total.

- Position : `latitude`, `longitude` (aussi dans `destination`).
- Plein : `fuel` (`gazole`, `e10`, `sp95`, `sp98`, `e85`, `gplc`), `consumption`,
  `liters`, et en option `hourlyValue`, `rangeKm`.
- Véhicule (plan) : `fuel`, `consumption`, `tank`, `startLiters`, et en option
  `hourlyValue`.
- Les trois recherches acceptent `avoidHighways` (`false` par défaut).
- Trajet : 400 km à vol d'oiseau au maximum, 1 000 km pour un plan.

## Données

- Prix : « Prix des carburants en France, flux instantané v2 » (data.economie.gouv.fr).
  Les prix de plus de 30 jours sont écartés. Les horaires viennent du même flux.
- Enseignes : OpenStreetMap, par l'API Overpass.
- Itinéraires : API de l'IGN, pour les stations les plus prometteuses (8 autour de
  soi, 6 sur un trajet) et la référence. Si elle échoue autour de soi, la distance
  est estimée et signalée. La ressource se change avec `ROUTING_RESOURCE`.
- Adresses : API de géocodage de l'IGN.
- Voitures : « ADEME Car Labelling » (data.ademe.fr).
- Cartes : « Plan IGN ».

Vérifier que ces services répondent : `npm run check:apis -w backend`.

## Vie privée

Les positions ne sont ni stockées ni journalisées. Elles sont envoyées à l'IGN pour
les itinéraires ; le service des prix ne reçoit que des points arrondis à environ
1 km (répartis le long du trajet en mode « Sur mon trajet »). Le bouton « Y aller »
ouvre Google Maps avec la station et, sur un trajet, l'arrivée (Waze : la station
seulement). La requête des enseignes est toujours la même : elle ne dit rien de toi. Les véhicules et les
réglages (dont les mesures de consommation) restent sur l'appareil. La marque et le
modèle saisis sont envoyés à l'ADEME. Le texte d'une adresse est envoyé à l'IGN pendant
la saisie, pour les suggestions.
La carte charge les fonds « Plan IGN » directement depuis l'appareil : l'IGN voit
l'adresse IP et la zone affichée.

## Journaux

- Backend : une ligne JSON par requête dans le terminal (méthode, chemin, statut,
  durée). Niveau réglable avec `LOG_LEVEL`.
- Web : section « Journal » en bas de la page (et console du navigateur).
- Ni la position, ni les corps de requête, ni les adresses IP n'y sont écrits.

## Sécurité

- API : en-têtes Helmet, requêtes limitées par appareil, JSON seulement (2 Ko max), champs inconnus refusés, aucune trace interne dans les réponses.
- API à l'écoute sur `127.0.0.1` uniquement.
- Web : Content-Security-Policy dans la page construite. Les autres en-têtes ne
  sont posés que par Vite : à reproduire chez l'hébergeur en production.
- Avant une mise en production : revoir `trust proxy` et la limite de requêtes
  selon l'hébergement.

## Conventions

- Code, noms de fichiers et commits en anglais (Conventional Commits).
- Fichiers en `kebab-case`, composants React en `PascalCase`.
- Textes affichés à l'utilisateur et documentation en français.

## À faire

- [ ] Hébergement en HTTPS
- [ ] Capacitor

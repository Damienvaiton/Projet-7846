# Plein rentable (projet 7846)

La station la moins chère au litre n'est pas forcément la plus rentable : il faut
compter le carburant brûlé pour y aller.

## Calcul

    litres du trajet = 2 × distance (km) × consommation (L/100 km) / 100
    coût réel        = prix au litre × (litres voulus + litres du trajet)
    gain             = coût réel de la station la plus proche − coût réel de la station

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

Vérifications : `npm run typecheck`, `npm test`, `npm run build`, `npm run audit`.
La CI GitHub Actions les relance à chaque push sur `main`, à chaque pull request
et chaque lundi.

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

| Route               | Corps (JSON)                                                          |
| ------------------- | --------------------------------------------------------------------- |
| `POST /api/nearby`  | `latitude`, `longitude`, `fuel`, `consumption`, `liters`, `radiusKm`  |
| `POST /api/geocode` | `query` (adresse)                                                     |

`fuel` : `gazole`, `e10`, `sp95`, `sp98`, `e85` ou `gplc`. `radiusKm` : 1 à 30.

## Données

- Prix : « Prix des carburants en France, flux instantané v2 » (data.economie.gouv.fr).
  Les prix de plus de 30 jours sont écartés. Le flux ne donne pas ici les enseignes.
- Distances : API d'itinéraire de l'IGN, pour les 8 meilleures stations et la plus
  proche. Si elle échoue, la distance est estimée (vol d'oiseau × 1,3) et signalée.
  La ressource se change avec `ROUTING_RESOURCE` (`bdtopo-osrm` par défaut).
- Adresses : API de géocodage de l'IGN.

Vérifier que ces services répondent : `npm run check:apis -w backend`.

## Vie privée

La position n'est ni stockée ni journalisée. Elle est envoyée à l'IGN pour les
distances ; le service des prix ne reçoit qu'un point arrondi à environ 1 km.
La carte charge les fonds « Plan IGN » directement depuis l'appareil : l'IGN voit
l'adresse IP et la zone affichée.

## Journaux

- Backend : une ligne JSON par requête dans le terminal (méthode, chemin, statut,
  durée). Niveau réglable avec `LOG_LEVEL`.
- Web : section « Journal » en bas de la page (et console du navigateur).
- Ni la position, ni les corps de requête, ni les adresses IP n'y sont écrits.

## Sécurité

- API : en-têtes Helmet, 60 requêtes par minute et par appareil, JSON seulement
  (32 Ko max), champs inconnus refusés, aucune trace interne dans les réponses.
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

- [ ] Mode « sur mon trajet »
- [ ] Noms des enseignes
- [ ] Prise en compte du temps de trajet
- [ ] Capacitor

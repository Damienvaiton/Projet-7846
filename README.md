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

Vérifications : `npm run typecheck`, `npm test`, `npm run build`.

## Tester sur le téléphone

La géolocalisation et l'installation de la PWA demandent le HTTPS.

1. Lancer `npm run dev:backend`, puis `npm run dev:phone`. Au premier lancement,
   `mkcert` est téléchargé et peut demander les droits administrateur.
2. Envoyer sur le téléphone le fichier `rootCA.pem` du dossier
   `~/.vite-plugin-mkcert` et l'installer comme certificat d'autorité.
   Sur iPhone, activer ensuite la confiance totale dans
   Réglages > Général > Informations > Réglages des certificats.
3. Sur le même Wi-Fi, ouvrir l'adresse « Network » affichée, en `https://`.

Ne jamais partager `rootCA-key.pem`.

Pour tester l'installation (service worker) :
`npm run build`, puis `npm run preview:phone -w web`.

## API

`POST /api/compare`

```json
{
  "consumption": 6,
  "liters": 40,
  "stations": [
    { "id": "A", "pricePerLiter": 1.75, "distanceKm": 2 },
    { "id": "B", "pricePerLiter": 1.69, "distanceKm": 12 }
  ]
}
```

Les stations reviennent classées par coût réel.

## À faire

- [ ] Prix : open data « Prix des carburants en France, flux instantané v2 »
- [ ] Distances : API d'itinéraire de la Géoplateforme IGN (5 requêtes/s par IP)
- [ ] Écran de saisie et liste des stations
- [ ] Mode « sur mon trajet »
- [ ] Capacitor

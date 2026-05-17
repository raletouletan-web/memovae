# MémoVAE simple backend

Backend minimal sans dépendance externe pour matérialiser l'architecture SaaS.

## Démarrage

```bash
node server/simple-backend.mjs
```

Le serveur écoute sur `http://localhost:8787` et stocke les données dans `server/data.json`.

## Routes

- `POST /auth/register`
- `POST /auth/login`
- `GET /texts/current`
- `PUT /texts/current`
- `POST /sessions`
- `GET /sessions`
- `GET /recommendations`

Les routes protégées attendent `Authorization: Bearer <token>`.
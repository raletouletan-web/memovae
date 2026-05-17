# MémoVAE - Architecture applicative

## Objectif produit

MémoVAE aide les candidats VAE à mémoriser leur texte de présentation orale, détecter les oublis et suivre leur préparation avant le jury.

## Frontend

- React, Vite et Tailwind CSS.
- Point d'entrée : `src/App.tsx`.
- Persistance locale dans le prototype : `localStorage`.
- Ecrans inclus : authentification simple, tableau de bord, import de texte, lecture active, texte masqué, test oral, scores, historique, simulation jury, architecture.

## Backend cible

- API REST Node.js, NestJS ou Express.
- Authentification email + mot de passe avec JWT et refresh token.
- Base SQL pour utilisateurs, textes, segments, mots clés, sessions et scores par paragraphe.
- Service d'analyse texte pour segmentation, extraction de mots stratégiques et recommandations de passages faibles.

## Logique métier

- Récupération active : l'utilisateur lit, masque, récite puis compare.
- Pondération du scoring : chiffres, verbes d'action, compétences métier et vocabulaire VAE pèsent davantage.
- Renforcement : les paragraphes avec score faible remontent en priorité dans les modes d'entrainement.
- Historique : chaque test oral ou simulation jury alimente la courbe de progression.

## Contrat API prévu

- `POST /auth/register` : création de compte.
- `POST /auth/login` : connexion.
- `GET /texts/current` : texte actif.
- `PUT /texts/current` : sauvegarde automatique.
- `POST /texts/current/analyze` : segmentation et mots clés.
- `POST /sessions` : enregistrement d'un test.
- `GET /sessions` : historique.
- `GET /recommendations` : passages faibles à retravailler.
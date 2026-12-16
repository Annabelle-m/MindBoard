# Jetons du design

Valeurs communes à toutes les pages et au popup, dans [extension/static/css/tokens.css](../../extension/static/css/tokens.css). Elles priment sur les anciennes maquettes (refonte du 16 décembre, d'après le popup validé).

| Rôle | Variable | Valeur |
| --- | --- | --- |
| Orange (logo), et son texte lisible | `--accent`, `--accent-text` | `#cf4a04`, `#b83c08` |
| Fond, surfaces | `--background`, `--surface`, `--surface-alt` | blanc cassé, blanc, gris chaud |
| Bordure | `--border` | `#ece6e2` |
| Rayon d'une carte, d'une commande, d'une pastille | `--radius-card`, `--radius-control`, `--radius-pill` | 14 px, 10 px, rond |
| Hauteur d'une commande, d'une puce | `--control-h`, `--chip-h` | 38 px, 34 px |
| Ombre d'une carte, d'un menu | `--shadow`, `--shadow-raised` | légère, marquée |
| Taille du texte | sur `:root` | 14 px (13 px dans le popup) |

Le mode sombre ne change que les couleurs.

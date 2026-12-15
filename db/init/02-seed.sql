-- Domaines interdits initiaux (D-05, liste à confirmer par le binôme).
-- Un domaine bloque aussi ses sous-domaines (fr.linkedin.com), contrôle fait par l'API (A-03).
INSERT INTO blocked_domains (domain, reason) VALUES
  ('linkedin.com', 'Conditions d''utilisation : réutilisation du contenu interdite'),
  ('facebook.com', 'Conditions d''utilisation : réutilisation du contenu interdite');

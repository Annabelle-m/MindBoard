// Code de récupération (mot de passe oublié, A-11) : génération et hachage. Sans dépendance aux routes.
import argon2 from 'argon2';
import { randomInt } from 'node:crypto';

/** Alphabet de Crockford : ni I, L, O, U, pour éviter les confusions à la recopie. 32 symboles × 16 = 80 bits. */
export const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const CODE_LENGTH = 16;

/** Nouveau code, affiché par groupes de 4 : `K7QF-2M9X-HD4R-8WZN`. randomInt s'appuie sur le générateur cryptographique. */
export function newRecoveryCode(): string {
  const chars = Array.from({ length: CODE_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]);
  return chars.join('').match(/.{4}/g)!.join('-');
}

/** Forme hachée et comparée : sans tirets ni espaces, en majuscules. */
export const normalize = (code: string) => code.replace(/[\s-]/g, '').toUpperCase();

/** Hash argon2id du code, seul conservé en base. */
export const hashRecoveryCode = (code: string) => argon2.hash(normalize(code));

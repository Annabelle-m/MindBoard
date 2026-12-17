// Coloration syntaxique de l'éditeur du bac à sable (spec docs/specs/cours.md, CA-21).
// Un découpage en jetons suffit : pas d'analyse complète, pas de bibliothèque. Les jetons deviennent des <span> en texte seul.
import { el } from './dom';
import { sandboxLanguage } from './sandbox';

export type TokenType = 'keyword' | 'literal' | 'string' | 'number' | 'comment' | 'function' | '';
export interface Token { type: TokenType; text: string }

interface Grammar {
  /** Commentaires, puis chaînes, puis nombres, puis mots. Une chaîne ou un commentaire pas fermé va jusqu'au bout. */
  pattern: RegExp;
  keywords: Set<string>;
  literals: Set<string>;
  caseless: boolean;
}

const words = (list: string) => new Set(list.split(' '));
const NUMBER = String.raw`\b(?:0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?\d+)?)n?\b`;

const GRAMMARS: Record<'javascript' | 'sql', Grammar> = {
  javascript: {
    pattern: new RegExp(String.raw`(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|('(?:\\[\s\S]|[^'\\\n])*'?|"(?:\\[\s\S]|[^"\\\n])*"?|\x60(?:\\[\s\S]|[^\x60\\])*\x60?)|(${NUMBER})|([A-Za-z_$][\w$]*)`, 'gy'),
    keywords: words('async await break case catch class const continue debugger default delete do else export extends finally for from function get if import in instanceof let new of return set static super switch this throw try typeof var void while with yield'),
    literals: words('true false null undefined NaN Infinity'),
    caseless: false,
  },
  sql: {
    pattern: new RegExp(String.raw`(--[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|('(?:''|[^'])*'?)|(${NUMBER})|([A-Za-z_][\w$]*)`, 'gy'),
    keywords: words('ADD ALL ALTER AND AS ASC AUTOINCREMENT BETWEEN BY CASE CHECK COLUMN CONSTRAINT CREATE CROSS DEFAULT DELETE DESC DISTINCT DROP ELSE END EXCEPT EXISTS FOREIGN FROM FULL GLOB GROUP HAVING IF IN INDEX INNER INSERT INTERSECT INTO IS JOIN KEY LEFT LIKE LIMIT NATURAL NOT OFFSET ON OR ORDER OUTER OVER PARTITION PRIMARY REFERENCES RETURNING RIGHT SELECT SET TABLE THEN UNION UNIQUE UPDATE USING VALUES VIEW WHEN WHERE WITH INTEGER INT TEXT REAL NUMERIC BLOB VARCHAR CHAR BOOLEAN DATE SERIAL CASCADE BEGIN COMMIT ROLLBACK TRANSACTION'),
    literals: words('NULL TRUE FALSE CURRENT_DATE CURRENT_TIME CURRENT_TIMESTAMP'),
    caseless: true,
  },
};

const TYPES: TokenType[] = ['comment', 'string', 'number'];

/** Découpe le code en jetons ; leur texte, mis bout à bout, redonne exactement le code. Null : langage non coloré. */
export function tokenize(language: string | null, code: string): Token[] | null {
  const name = sandboxLanguage(language);
  if (!name) return null;
  const { pattern, keywords, literals, caseless } = GRAMMARS[name];
  const tokens: Token[] = [];
  const push = (type: TokenType, text: string) => {
    const previous = tokens.at(-1);
    if (!type && previous && !previous.type) previous.text += text;
    else tokens.push({ type, text });
  };
  let index = 0;
  while (index < code.length) {
    pattern.lastIndex = index;
    const match = pattern.exec(code);
    if (!match) { // aucun jeton ici : un caractère ordinaire (ponctuation, espace…)
      push('', code[index]!);
      index += 1;
      continue;
    }
    const [text, , , , word] = match;
    if (word === undefined) push(TYPES[match.slice(1, 4).findIndex((group) => group !== undefined)]!, text);
    else push(wordType(word, code, index, text.length, keywords, literals, caseless), text);
    index += text.length;
  }
  return tokens;
}

function wordType(word: string, code: string, start: number, length: number, keywords: Set<string>, literals: Set<string>, caseless: boolean): TokenType {
  const call = /^\s*\(/.test(code.slice(start + length, start + length + 20));
  if (/\.\s*$/.test(code.slice(Math.max(0, start - 20), start))) return call ? 'function' : ''; // propriété : obj.return, t.id ; méthode : notes.reduce(
  const key = caseless ? word.toUpperCase() : word;
  if (literals.has(key)) return 'literal';
  if (keywords.has(key)) return 'keyword';
  return call ? 'function' : '';
}

/** Le code coloré, en <span> de texte seul (jamais de HTML), ou le texte brut pour un autre langage. */
export function highlight(language: string | null, code: string): Node[] {
  const tokens = tokenize(language, code);
  if (!tokens) return [document.createTextNode(code)];
  return tokens.map(({ type, text }) => (type ? el('span', `tok-${type}`, text) : document.createTextNode(text)));
}

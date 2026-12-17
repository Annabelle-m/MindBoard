// Coloration syntaxique de l'éditeur du bac à sable (spec docs/specs/cours.md, CA-21).
import { expect, it } from 'vitest';
import { tokenize } from '../src/lib/highlight';

/** Jetons colorés seulement, sous la forme « type:texte ». */
const colored = (language: string, code: string) => tokenize(language, code)!.filter(({ type }) => type).map(({ type, text }) => `${type}:${text}`);

it('CA-21 : le texte est rendu à l\'identique, caractère pour caractère', () => {
  const code = "const s = 'a\\'b';\n// fin\r\n\tlet x = `t ${1}` /* bloc\n*/ ;é€😀";
  expect(tokenize('javascript', code)!.map(({ text }) => text).join('')).toBe(code);
  const sql = "SELECT nom, 'l''été' FROM \"clients\" -- note\nWHERE id >= 2.5;";
  expect(tokenize('sql', sql)!.map(({ text }) => text).join('')).toBe(sql);
});

it('CA-21 : JavaScript, dans l\'ordre', () => {
  expect(colored('javascript', "const total = somme([1, 2.5e3, 0xff]); // calcul\nif (ok === true) return 'oui' + \"non\" + `x`;"))
    .toEqual(['keyword:const', 'function:somme', 'number:1', 'number:2.5e3', 'number:0xff', 'comment:// calcul',
      'keyword:if', 'literal:true', 'keyword:return', "string:'oui'", 'string:"non"', 'string:`x`']);
  expect(colored('js', 'a = null /* multi\nligne */ + undefined')).toEqual(['literal:null', 'comment:/* multi\nligne */', 'literal:undefined']);
});

it('CA-21 : un identifiant qui contient un mot-clé n\'est pas coloré', () => {
  expect(colored('javascript', 'const iffy = constante + newValue; obj.return')).toEqual(['keyword:const']);
  expect(colored('javascript', 'notes.reduce(f); obj.if (x)')).toEqual(['function:reduce', 'function:if']);
});

it('CA-21 : une chaîne ou un commentaire pas encore fermé colore la suite pendant la frappe', () => {
  expect(colored('javascript', "x = 'pas fini")).toEqual(["string:'pas fini"]);
  expect(colored('javascript', '/* pas fini\nconst a')).toEqual(['comment:/* pas fini\nconst a']);
  expect(colored('sql', "SELECT 'pas fini")).toEqual(['keyword:SELECT', "string:'pas fini"]);
});

it('CA-21 : SQL, mots-clés en majuscules ou minuscules', () => {
  expect(colored('sql', "select COUNT(*), nom FROM clients WHERE nom IS NOT NULL AND id > 1 -- filtre\nOrder By nom; /* x */"))
    .toEqual(['keyword:select', 'function:COUNT', 'keyword:FROM', 'keyword:WHERE', 'keyword:IS', 'keyword:NOT', 'literal:NULL', 'keyword:AND',
      'number:1', 'comment:-- filtre', 'keyword:Order', 'keyword:By', 'comment:/* x */']);
  expect(colored('postgresql', "INSERT INTO t VALUES ('l''été', TRUE)")).toEqual(['keyword:INSERT', 'keyword:INTO', 'keyword:VALUES', "string:'l''été'", 'literal:TRUE']);
});

it('CA-21 : autre langage, pas de coloration', () => {
  expect(tokenize('python', 'def f(): pass')).toBeNull();
  expect(tokenize(null, 'x')).toBeNull();
});

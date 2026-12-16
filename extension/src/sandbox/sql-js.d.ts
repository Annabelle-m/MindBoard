// Partie de sql.js utilisée ici : le paquet ne fournit pas ses types.
declare module 'sql.js' {
  export interface Database {
    exec(sql: string): { columns: string[]; values: unknown[][] }[];
    close(): void;
  }
  export default function initSqlJs(options: { wasmBinary: ArrayBuffer }): Promise<{ Database: new () => Database }>;
}

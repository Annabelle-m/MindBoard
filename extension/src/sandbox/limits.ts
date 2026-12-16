// Partagé entre la page et le worker, sans charger les interpréteurs dans la page.
export const TIME_LIMIT_MS = 3_000;

export interface RunResult {
  ok: boolean;
  output: string;
}

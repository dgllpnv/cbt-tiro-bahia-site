// Busca sem acento e sem diferenciar maiusculas ("joao" acha "João").
// Mesmo criterio do backend (backend/src/lib/accentSearch.ts) para os
// filtros feitos no proprio navegador.

export function normalizeSearch(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** `true` se algum dos textos contem o termo (ja normalizado ou nao). */
export function matchesSearch(term: string, ...texts: (string | null | undefined)[]): boolean {
  const q = normalizeSearch(term.trim());
  if (!q) return true;
  return texts.some((t) => !!t && normalizeSearch(t).includes(q));
}

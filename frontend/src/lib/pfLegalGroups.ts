// Grupos legais de arma aceitos pelo DPA Base da Policia Federal (campo
// GRUPO_ARMA do CSV de habitualidade), conforme Decreto 11.615/2023.
// Espelho de backend/src/lib/pfDpaBase.ts — alterar os dois.

export const PF_LEGAL_GROUPS = ['ACLP', 'ACRR', 'ALLP', 'ALLR', 'ALRP', 'ALRR', 'ALRSP'] as const;
export type PfLegalGroup = (typeof PF_LEGAL_GROUPS)[number];

export const PF_LEGAL_GROUP_LABELS: Record<PfLegalGroup, string> = {
  ACLP: 'ACLP — Curta, uso permitido (art. 11, I)',
  ALRP: 'ALRP — Longa raiada de repetição, permitido (art. 11, II)',
  ALLP: 'ALLP — Longa de alma lisa, permitido (art. 11, III)',
  ALRSP: 'ALRSP — Longa raiada semiautomática, permitido (art. 11, IV)',
  ACRR: 'ACRR — Curta, uso restrito (art. 12, III)',
  ALRR: 'ALRR — Longa raiada, uso restrito (art. 12, IV)',
  ALLR: 'ALLR — Longa de alma lisa, uso restrito (art. 12, V)',
};

const RESTRICTED_HANDGUN = /(9\s*mm|9x19|9\s*luger|parabellum|\.?40\b|\.?45\b|\.?357|10\s*mm|\.?44\b|\.?454|5[.,]7|\.?50\b)/i;
const PERMITTED_HANDGUN = /(\.?22\b|\.?25\b|\.?32\b|\.?380|\.?38\b)/i;
const RESTRICTED_RIFLE = /(5[.,]56|\.?223|7[.,]62|\.?308|\.?30-?06|\.?300|6[.,]5|\.?338|\.?50\b)/i;
const PERMITTED_SHOTGUN = /^\s*(cal\.?\s*)?(12|16|20|24|28|32|36|\.?410)\b/i;

/**
 * Sugestao pelo tipo + calibre — SEMPRE confirmada pela pessoa.
 * Curta acima de 300 lb-pe (9mm, .40, .45, .357...) = restrita.
 * Longa raiada permitida pode ser de repeticao ou semiautomatica: sem sugestao.
 */
export function suggestLegalGroup(category: string | null | undefined, caliber: string | null | undefined): PfLegalGroup | null {
  const cal = (caliber ?? '').trim();
  if (!cal) return null;
  if (category === 'PISTOL' || category === 'REVOLVER') {
    if (RESTRICTED_HANDGUN.test(cal)) return 'ACRR';
    if (PERMITTED_HANDGUN.test(cal)) return 'ACLP';
    return null;
  }
  if (category === 'SHOTGUN') return PERMITTED_SHOTGUN.test(cal) ? 'ALLP' : null;
  if (category === 'RIFLE') return RESTRICTED_RIFLE.test(cal) ? 'ALRR' : null;
  return null;
}

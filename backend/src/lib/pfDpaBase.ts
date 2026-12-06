// =====================================================
// pfDpaBase.ts — CSV de habitualidade para o DPA Base (Policia Federal)
//
// Layout oficial: guia "DPA Base – Entidade de tiro" (gov.br/pf) e
// Portaria DG/PF 19.109/2026. 20 campos, nesta ordem, UTF-8, separador
// virgula, todos os campos entre aspas duplas, SEM apostrofo no conteudo,
// datas DD/MM/AAAA, data-hora DD/MM/AAAA HH24:MI:SS, CPF/CNPJ so digitos.
//
// Uma linha = uma pratica = uma linha de tiro da visita (VisitDetail: uma
// arma numa visita). Habitualidade manual tambem gera VisitDetail (Visit
// fantasma [MANUAL]), entao entra pelo mesmo caminho.
//
// Linha com dado obrigatorio faltando NAO vai para o arquivo: volta como
// pendencia para a equipe corrigir o cadastro e gerar de novo. Um registro
// invalido pode fazer o importador da PF recusar o arquivo inteiro.
//
// `legalGroup`/`suggestLegalGroup` estao duplicados em
// frontend/src/lib/pfLegalGroups.ts — alterar os dois.
// =====================================================

export const PF_CSV_HEADER = [
  'CPF',
  'NUMERO_CR',
  'VALIDADE_CR',
  'NUMERO_REGISTRO_ARMA',
  'ORGAO_EMISSOR_REGISTRO_ARMA',
  'NUMERO_SERIE_ARMA',
  'MARCA_FABRICANTE',
  'NUMERO_CRAF',
  'GRUPO_ARMA',
  'LIVRO_SISTEMA',
  'FOLHA_NUMERO',
  'DATA_HORA_LANCAMENTO',
  'DATA_HORA_PARTICIPACAO',
  'TOTAL_DISPAROS',
  'TIPO_EVENTO',
  'NIVEL',
  'CNPJ_ENTIDADE_EVENTO',
  'CNPJ_CLUBE',
  'CR_CLUBE',
  'VALIDADE_CR_CLUBE',
] as const;

/** Grupos legais aceitos pelo DPA Base (Decreto 11.615/2023). */
export const PF_LEGAL_GROUPS = ['ACLP', 'ACRR', 'ALLP', 'ALLR', 'ALRP', 'ALRR', 'ALRSP'] as const;
export type PfLegalGroup = (typeof PF_LEGAL_GROUPS)[number];

export const LIVRO_SISTEMA = 'Portal CBT - Clube Baiano de Tiro';

const REGISTRATION_BODY_NAMES: Record<string, string> = {
  EXERCITO: 'Exército Brasileiro',
  PF: 'Polícia Federal',
};

// ── Sugestao de grupo legal ────────────────────────────────────────────────
// So SUGERE (a tela pede confirmacao). Regra do decreto: arma curta com
// municao acima de 300 lb-pe (9mm, .40, .45, .357...) e de uso restrito.
// Longa raiada permitida pode ser de repeticao (ALRP) ou semiautomatica
// (ALRSP) — o cadastro nao sabe o mecanismo, entao nao sugerimos.

const RESTRICTED_HANDGUN = /(9\s*mm|9x19|9\s*luger|parabellum|\.?40\b|\.?45\b|\.?357|10\s*mm|\.?44\b|\.?454|5[.,]7|\.?50\b)/i;
const PERMITTED_HANDGUN = /(\.?22\b|\.?25\b|\.?32\b|\.?380|\.?38\b)/i;
const RESTRICTED_RIFLE = /(5[.,]56|\.?223|7[.,]62|\.?308|\.?30-?06|\.?300|6[.,]5|\.?338|\.?50\b)/i;
const PERMITTED_SHOTGUN = /^\s*(cal\.?\s*)?(12|16|20|24|28|32|36|\.?410)\b/i;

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

// ── Formatacao ─────────────────────────────────────────────────────────────

export function onlyDigits(v: string | null | undefined): string {
  return (v ?? '').replace(/\D/g, '');
}

/** Remove apostrofos, aspas e quebras de linha (proibidos/perigosos no CSV). */
export function cleanText(v: string | null | undefined): string {
  return (v ?? '').replace(/['"`´‘’“”]/g, '').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

/** CPF com digitos verificadores validos (rejeita 000..., 111... etc.). */
export function isValidCpf(v: string | null | undefined): boolean {
  const d = onlyDigits(v);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const calc = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return calc(9) === Number(d[9]) && calc(10) === Number(d[10]);
}

/** CNPJ com digitos verificadores validos. */
export function isValidCnpj(v: string | null | undefined): boolean {
  const d = onlyDigits(v);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const calc = (len: number) => {
    const w = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const sum = w.reduce((acc, wi, i) => acc + Number(d[i]) * wi, 0);
    const r = sum % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(12) === Number(d[12]) && calc(13) === Number(d[13]);
}

/** Texto provisorio deixado no cadastro (ex.: "CR-PJ-PENDENTE"). */
const isPlaceholder = (v: string | null | undefined) => /pendente|a\s*definir|xxx|^-+$/i.test(v ?? '');

const pad = (n: number) => String(n).padStart(2, '0');

/** Data-calendario (@db.Date, meia-noite UTC) → DD/MM/AAAA. */
export function fmtDate(d: Date | null | undefined): string {
  if (!d) return '';
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}

const BAHIA_PARTS = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Bahia',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
  hourCycle: 'h23',
});

/** Instante → DD/MM/AAAA HH:MM:SS no horario de Salvador (independe do TZ do servidor). */
export function fmtDateTimeBahia(d: Date | null | undefined): string {
  if (!d) return '';
  const p: Record<string, string> = {};
  for (const part of BAHIA_PARTS.formatToParts(d)) p[part.type] = part.value;
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}:${p.second}`;
}

/** Serializa linhas no formato exigido (todos os campos entre aspas). */
export function toPfCsv(rows: string[][]): string {
  const line = (cols: readonly string[]) => cols.map((c) => `"${cleanText(c)}"`).join(',');
  return [line(PF_CSV_HEADER), ...rows.map(line)].join('\r\n') + '\r\n';
}

// ── Montagem das linhas ────────────────────────────────────────────────────

export interface PfClubData {
  cnpj: string | null;
  crPj: string | null;
  crPjValidUntil: Date | null;
}

export interface PfPracticeInput {
  detailId: string;
  shotsFired: number;
  createdAt: Date;
  firearmOwnership: string | null;
  firearmSerial: string | null;
  firearmRegistrationId: string | null;
  firearmName: string | null;
  caliber: string;
  member: { id: string; fullName: string; memberNumber: string | null; cpf: string; cr: string | null; crExpiry: Date | null };
  visit: { visitDate: Date; checkInTime: Date; activityType: string | null };
  firearm: {
    id: string;
    category: string;
    brand: string | null;
    model: string | null;
    caliber: string | null;
    serialNumber: string | null;
    registrationId: string | null;
    registrationBody: string | null;
    crafNumber: string | null;
    legalGroup: string | null;
  } | null;
}

export interface PfRowResult {
  row: string[] | null;
  /** Impedem a linha de ir para o arquivo. */
  errors: string[];
  /** Linha vai, mas vale conferir. */
  warnings: string[];
}

export function clubErrors(club: PfClubData | null): string[] {
  const errs: string[] = [];
  if (!club || !isValidCnpj(club.cnpj)) errs.push('CNPJ do clube ausente ou inválido');
  if (!club?.crPj?.trim() || isPlaceholder(club.crPj)) errs.push('CR do clube não informado (ou provisório)');
  if (!club?.crPjValidUntil) errs.push('Validade do CR do clube não informada');
  return errs;
}

export function buildPfRow(p: PfPracticeInput, club: PfClubData): PfRowResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const cpf = onlyDigits(p.member.cpf);
  if (!isValidCpf(cpf)) errors.push('CPF inválido');
  if (!p.member.cr?.trim() || isPlaceholder(p.member.cr)) errors.push('Sócio sem número de CR');
  if (!p.member.crExpiry) errors.push('Sócio sem validade do CR');
  else if (p.member.crExpiry.getTime() < p.visit.visitDate.getTime()) warnings.push('CR vencido na data do tiro');

  const f = p.firearm;
  if (!f) {
    errors.push(
      p.firearmOwnership === 'THIRD_PARTY'
        ? 'Arma de terceiro/clube (sem registro no acervo)'
        : 'Arma não vinculada ao acervo do sócio',
    );
  }
  // Snapshot gravado no tiro tem prioridade (documento historico); o
  // cadastro atual da arma completa o que o snapshot nao tem.
  const registration = cleanText(p.firearmRegistrationId || f?.registrationId);
  const serial = cleanText(p.firearmSerial || f?.serialNumber);
  const brand = cleanText(f?.brand);
  const body = f?.registrationBody ? REGISTRATION_BODY_NAMES[f.registrationBody] ?? '' : '';
  const group = f?.legalGroup && (PF_LEGAL_GROUPS as readonly string[]).includes(f.legalGroup) ? f.legalGroup : '';
  if (f) {
    if (!registration) errors.push('Arma sem nº de registro (SIGMA/SINARM)');
    if (!body) errors.push('Arma sem órgão de registro');
    if (!serial) errors.push('Arma sem nº de série');
    if (!brand) errors.push('Arma sem marca');
    if (!group) errors.push('Arma sem grupo legal (PF)');
    if (!f.crafNumber?.trim()) warnings.push('Arma sem nº do CRAF');
  }
  if (!(p.shotsFired > 0)) errors.push('Linha sem disparos');

  if (errors.length > 0) return { row: null, errors, warnings };

  const isCompetition = p.visit.activityType === 'COMPETITION';
  const row = [
    cpf,
    cleanText(p.member.cr),
    fmtDate(p.member.crExpiry),
    registration,
    body,
    serial,
    brand,
    cleanText(f!.crafNumber),
    group,
    LIVRO_SISTEMA,
    p.detailId,
    fmtDateTimeBahia(p.createdAt),
    fmtDateTimeBahia(p.visit.checkInTime),
    String(p.shotsFired),
    isCompetition ? 'Competição' : 'Treinamento',
    // A PF nao define NIVEL para treino; pratica no proprio clube = Municipal.
    // Competicoes registradas aqui sao as do clube (promotor = o clube).
    'Municipal',
    isCompetition ? onlyDigits(club.cnpj) : '',
    onlyDigits(club.cnpj),
    cleanText(club.crPj),
    fmtDate(club.crPjValidUntil),
  ];
  return { row, errors, warnings };
}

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
// Geracao automatica: cada campo vem do melhor dado que o sistema tem
// (acervo do socio, senao o registro do tiro). Campo sem dado vai vazio e
// so CPF invalido / zero disparos tiram a pratica do arquivo.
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
  // Sem cadastro da arma (so o calibre do tiro): deduz pelo calibre. Calibres
  // de fuzil e espingarda primeiro; o resto e o tipico de arma curta no clube.
  if (!category) {
    if (/(5[.,]56|\.?223|7[.,]62|\.?308|\.?30-?06)/i.test(cal)) return 'ALRR';
    if (PERMITTED_SHOTGUN.test(cal) || /\bGA\b|gauge/i.test(cal)) return 'ALLP';
    if (RESTRICTED_HANDGUN.test(cal)) return 'ACRR';
    if (PERMITTED_HANDGUN.test(cal)) return 'ACLP';
  }
  return null;
}

// ── Dados da arma a partir do registro do tiro ─────────────────────────────
// O check-in grava o nome da arma como "G3C (SIGMA 2425886)": modelo e nº do
// registro. Quando a arma nao esta vinculada ao acervo, e daqui que sai o
// registro, o orgao (SIGMA = Exercito, SINARM = PF) e a marca.

const MODEL_BRANDS: Array<[RegExp, string]> = [
  [/\bglock\b/i, 'Glock'],
  [/\bimbel\b|\bmd[0-9]\b/i, 'Imbel'],
  [/\bcbc\b/i, 'CBC'],
  [/\bcz\b/i, 'CZ'],
  [/\bsig\b|sig\s*sauer|\bp320\b/i, 'Sig Sauer'],
  [/\bbersa\b/i, 'Bersa'],
  [/\bberetta\b/i, 'Beretta'],
  [/\bsmith|\bs&w\b|\bm&p\b/i, 'Smith & Wesson'],
  [/\brossi\b/i, 'Rossi'],
  [/\bboito\b/i, 'Boito'],
  [/\bhatsan\b/i, 'Hatsan'],
  // Linhas da Taurus: G2C/G3C/G3 TORO/G2/GX4, TS9, TH9, PT, RT, T4, 85...
  [/\btaurus\b|^\s*(g[23x]\s*c?\b|g3\s*t\.?o\.?r\.?o|gx4|ts\s*9|th\s*9|th\d|pt\s*\d|pt\s*g|rt\s*\d|rt\b|t4\b)/i, 'Taurus'],
];

export function parseShotFirearmName(name: string | null | undefined): {
  model: string;
  registration: string;
  registrationBody: string;
  brand: string;
} {
  const text = (name ?? '').trim();
  const m = text.match(/\((SIGMA|SINARM)\s*([^)]*)\)/i);
  const model = cleanText(text.replace(/\((SIGMA|SINARM)[^)]*\)/i, ''));
  const registration = m ? cleanText(m[2]) : '';
  const registrationBody = m ? (m[1].toUpperCase() === 'SIGMA' ? REGISTRATION_BODY_NAMES.EXERCITO : REGISTRATION_BODY_NAMES.PF) : '';
  const brand = MODEL_BRANDS.find(([re]) => re.test(model))?.[1] ?? '';
  return { model, registration, registrationBody, brand };
}

const normCal = (c: string | null | undefined) => (c ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const normReg = (c: string | null | undefined) => (c ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/**
 * Acha no acervo do socio a arma usada no tiro quando o registro nao foi
 * vinculado: mesmo nº de registro/serie; senao a unica arma do calibre.
 */
export function matchAcervoFirearm<F extends { registrationId: string | null; serialNumber: string | null; caliber: string | null }>(
  acervo: F[],
  shot: { firearmName: string | null; firearmRegistrationId: string | null; firearmSerial: string | null; caliber: string },
): F | null {
  if (acervo.length === 0) return null;
  const reg = normReg(shot.firearmRegistrationId || parseShotFirearmName(shot.firearmName).registration);
  if (reg) {
    const byReg = acervo.find((f) => normReg(f.registrationId) === reg || normReg(f.serialNumber) === reg);
    if (byReg) return byReg;
  }
  const serial = normReg(shot.firearmSerial);
  if (serial) {
    const bySerial = acervo.find((f) => normReg(f.serialNumber) === serial);
    if (bySerial) return bySerial;
  }
  const cal = normCal(shot.caliber);
  if (!cal) return null;
  const byCal = acervo.filter((f) => normCal(f.caliber) === cal);
  return byCal.length === 1 ? byCal[0] : null;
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

/**
 * Data-hora da participacao: sempre o dia da visita (@db.Date). A hora vem
 * do check-in quando ele cai nesse mesmo dia em Salvador; registros
 * importados guardam o check-in como meia-noite UTC (= 21h do dia anterior
 * na Bahia), e ai a hora vai 00:00:00 para nao trocar o dia.
 */
export function participationDateTime(visitDate: Date, checkIn: Date | null | undefined): string {
  const day = fmtDate(visitDate);
  const at = fmtDateTimeBahia(checkIn);
  return at.startsWith(day) ? at : `${day} 00:00:00`;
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
  /** null = pratica nao pode ir (CPF invalido ou sem disparos). */
  row: string[] | null;
  excludedReason?: string;
  /** Campos que foram em branco por falta de dado no sistema. */
  blankFields: string[];
}

/** Dados do clube que faltam (o arquivo sai mesmo assim, com o campo vazio). */
export function clubErrors(club: PfClubData | null): string[] {
  const errs: string[] = [];
  if (!club || !isValidCnpj(club.cnpj)) errs.push('CNPJ do clube');
  if (!club?.crPj?.trim() || isPlaceholder(club.crPj)) errs.push('CR do clube');
  if (!club?.crPjValidUntil) errs.push('Validade do CR do clube');
  return errs;
}

// Monta a linha com o melhor dado disponivel: cadastro da arma no acervo,
// senao o que foi gravado no tiro (nome "Modelo (SIGMA nº)", calibre).
// So fica de fora o que nao identifica a pessoa (CPF invalido) ou nao e
// pratica (zero disparos); o resto vai, com o campo vazio se nao houver dado.
export function buildPfRow(p: PfPracticeInput, club: PfClubData): PfRowResult {
  const cpf = onlyDigits(p.member.cpf);
  if (!isValidCpf(cpf)) return { row: null, excludedReason: 'CPF inválido no cadastro', blankFields: [] };
  if (!(p.shotsFired > 0)) return { row: null, excludedReason: 'Registro sem disparos', blankFields: [] };

  const f = p.firearm;
  const shot = parseShotFirearmName(p.firearmName);
  const registration = cleanText(p.firearmRegistrationId || f?.registrationId || shot.registration);
  const body = (f?.registrationBody && REGISTRATION_BODY_NAMES[f.registrationBody]) || shot.registrationBody;
  const serial = cleanText(p.firearmSerial || f?.serialNumber);
  const brand = cleanText(f?.brand) || shot.brand;
  const savedGroup = f?.legalGroup && (PF_LEGAL_GROUPS as readonly string[]).includes(f.legalGroup) ? f.legalGroup : '';
  const group = savedGroup || suggestLegalGroup(f?.category ?? null, f?.caliber || p.caliber) || '';
  const cr = isPlaceholder(p.member.cr) ? '' : cleanText(p.member.cr);
  const clubCnpj = isValidCnpj(club.cnpj) ? onlyDigits(club.cnpj) : '';
  const clubCr = isPlaceholder(club.crPj) ? '' : cleanText(club.crPj);

  const blankFields: string[] = [];
  if (!cr) blankFields.push('CR do sócio');
  if (!p.member.crExpiry) blankFields.push('Validade do CR do sócio');
  if (!registration) blankFields.push('Registro da arma');
  if (!body) blankFields.push('Órgão do registro');
  if (!serial) blankFields.push('Nº de série');
  if (!brand) blankFields.push('Marca');
  if (!f?.crafNumber?.trim()) blankFields.push('Nº do CRAF');
  if (!group) blankFields.push('Grupo da arma');

  const isCompetition = p.visit.activityType === 'COMPETITION';
  const row = [
    cpf,
    cr,
    fmtDate(p.member.crExpiry),
    registration,
    body,
    serial,
    brand,
    cleanText(f?.crafNumber),
    group,
    LIVRO_SISTEMA,
    p.detailId,
    fmtDateTimeBahia(p.createdAt),
    participationDateTime(p.visit.visitDate, p.visit.checkInTime),
    String(p.shotsFired),
    isCompetition ? 'Competição' : 'Treinamento',
    // A PF nao define NIVEL para treino; pratica no proprio clube = Municipal.
    // Competicoes registradas aqui sao as do clube (promotor = o clube).
    'Municipal',
    isCompetition ? clubCnpj : '',
    clubCnpj,
    clubCr,
    fmtDate(club.crPjValidUntil),
  ];
  return { row, blankFields };
}

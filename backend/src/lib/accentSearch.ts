import { Prisma } from '@prisma/client';
import { prisma } from './prisma.js';

// =====================================================
// Busca sem acento (pedido do clube: "Joao" acha "João" e vice-versa).
//
// O `contains + mode: 'insensitive'` do Prisma so ignora maiusculas. Em vez
// de depender da extensao `unaccent` (exigiria CREATE EXTENSION em producao),
// usamos translate() nativo do Postgres nos dois lados: coluna e termo ficam
// sem acento e em minusculas. A funcao devolve os ids que casam; a rota
// soma `{ id: { in: ids } }` ao OR que ja existia, sem mudar o resto.
// =====================================================

const ACCENTED = 'áàâãäåéèêëíìîïóòôõöúùûüçñýÿÁÀÂÃÄÅÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑÝ';
const PLAIN = 'aaaaaaeeeeiiiiooooouuuucnyyAAAAAAEEEEIIIIOOOOOUUUUCNY';

/** Remove acentos e passa para minusculas (lado JS da comparacao). */
export function normalizeSearch(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

// Tabelas/colunas permitidas: identificadores entram no SQL via Prisma.raw,
// por isso so valores fixos daqui (nunca vindos da requisicao).
const SEARCHABLE = {
  User: ['fullName', 'email'],
  Product: ['name', 'description', 'caliber'],
  Equipment: ['name', 'description', 'brand', 'model', 'caliber'],
} as const;

type SearchTable = keyof typeof SEARCHABLE;

const MAX_IDS = 2000;

/**
 * Ids da tabela cujo texto (colunas da whitelist) contem o termo, ignorando
 * acentos e maiusculas. Para User tambem casa CPF so pelos digitos, com ou
 * sem mascara ("123.456" acha "12345678900" e vice-versa).
 * Erro no SQL nao derruba a busca: devolve [] e a rota segue com o filtro
 * antigo.
 */
export async function idsMatchingUnaccent(table: SearchTable, term: string): Promise<string[]> {
  const needle = normalizeSearch(term.trim());
  if (!needle) return [];
  const like = `%${needle.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

  const conditions: Prisma.Sql[] = SEARCHABLE[table].map(
    (col) =>
      Prisma.sql`lower(translate(coalesce(${Prisma.raw(`"${col}"`)}, ''), ${ACCENTED}, ${PLAIN})) LIKE ${like}`,
  );

  if (table === 'User') {
    const digits = term.replace(/\D/g, '');
    if (digits.length >= 3) {
      conditions.push(Prisma.sql`regexp_replace(coalesce("cpf", ''), '\\D', '', 'g') LIKE ${`%${digits}%`}`);
    }
  }

  try {
    const rows = await prisma.$queryRaw<{ id: string }[]>(
      Prisma.sql`SELECT "id" FROM ${Prisma.raw(`"${table}"`)} WHERE ${Prisma.join(conditions, ' OR ')} LIMIT ${MAX_IDS}`,
    );
    return rows.map((r) => r.id);
  } catch (error) {
    console.error(`[accentSearch] Falha na busca sem acento em ${table}:`, error);
    return [];
  }
}

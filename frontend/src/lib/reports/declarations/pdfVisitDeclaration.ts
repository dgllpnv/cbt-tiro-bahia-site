// =====================================================
// pdfVisitDeclaration.ts — Declaracao de Visita (visitante)
//
// Equivalente a Declaracao de Habitualidade para quem NAO e associado:
// o clube declara que o visitante esteve em suas dependencias e praticou
// tiro nas datas listadas. Nao fala em habitualidade/CR/nivel (visitante
// nao acumula habitualidade) e nao traz "minimo 8 / Atende".
// Assinada pelo clube (e-CPF), como a habitualidade.
// =====================================================

import {
  startReport,
  finalizeReport,
  addAutoTable,
  addCalloutBox,
  addParagraph,
  addSectionTitle,
  addKeyValueGrid,
  addSignatureBlock,
  ensureSpace,
  fmtDate,
  fmtCpf,
  fmtPhone,
  type ReportClubInfo,
} from '../_shared/reportBase';
import { ammunitionTypeLabels } from '@/lib/constants';
import type { VisitDeclarationPacket, VisitDeclarationVisit } from '@/services/documentsService';

// "2026-04-01" (date-only) -> "01/04/2026", sem passar por fuso local.
function fmtIsoDay(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

// Hora no fuso da Bahia (UTC-3, sem horario de verao).
function fmtTimeBahia(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(new Date(iso).getTime() - 3 * 3600 * 1000);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

function activityLabel(t: string | null): string {
  return t === 'COMPETITION' ? 'Competição' : 'Treinamento';
}

// Uma linha por arma/calibre da visita; data/horario so na primeira.
function visitRows(v: VisitDeclarationVisit, idx: number): string[][] {
  const head = [
    String(idx + 1),
    fmtIsoDay(v.visitDate),
    v.checkOutTime
      ? `${fmtTimeBahia(v.checkInTime)} – ${fmtTimeBahia(v.checkOutTime)}`
      : fmtTimeBahia(v.checkInTime),
    activityLabel(v.activityType),
  ];
  if (v.details.length === 0) {
    return [[...head, '—', 'Sem disparos registrados', '—', '—']];
  }
  return v.details.map((d, i) => [
    ...(i === 0 ? head : ['', '', '', '']),
    d.caliber,
    d.firearmName || '—',
    String(d.shotsFired ?? 0),
    d.ammunitionType ? ammunitionTypeLabels[d.ammunitionType] ?? d.ammunitionType : '—',
  ]);
}

export async function buildVisitDeclarationPdf(packet: VisitDeclarationPacket) {
  const club: ReportClubInfo = { ...packet.club };
  const periodLabel =
    packet.period.from === packet.period.to
      ? fmtIsoDay(packet.period.from)
      : `${fmtIsoDay(packet.period.from)} a ${fmtIsoDay(packet.period.to)}`;

  const ctx = await startReport(
    {
      title: 'DECLARAÇÃO DE VISITA',
      subtitle: `Período: ${periodLabel}`,
      category: 'DECLARACOES',
      isOfficial: true,
      legalRefs: ['Decreto 11.615/2023', 'Portaria 166-COLOG/C Ex/2023'],
    },
    club,
  );

  const v = packet.visitor;
  addSectionTitle(ctx, 'Identificação do visitante');
  const endereco =
    [
      [v.address, v.neighborhood].filter(Boolean).join(', '),
      [v.city, v.state].filter(Boolean).join('/'),
      v.zipCode ? `CEP ${v.zipCode}` : null,
    ]
      .filter(Boolean)
      .join(' — ') || '—';
  const rg = v.rg ? `${v.rg}${v.rgIssuer ? ` ${v.rgIssuer}` : ''}` : '—';

  // CR e validade so aparecem quando preenchidos no cadastro do visitante.
  const crRows: Array<[string, string]> = v.cr
    ? [
        ['CR', v.cr],
        ['Validade do CR', v.crExpiry ? fmtIsoDay(v.crExpiry) : '—'],
      ]
    : [];
  addKeyValueGrid(ctx, [
    ['Nome completo', v.fullName],
    ['CPF', fmtCpf(v.cpf)],
    ['RG', rg],
    ['Data de nascimento', fmtDate(v.dateOfBirth)],
    ...crRows,
    ['Telefone', fmtPhone(v.phone)],
    ['Endereço', endereco],
  ]);

  ctx.cursorY += 2;
  addCalloutBox(
    ctx,
    `Período de referência: ${periodLabel} — ${packet.totals.visits} visita(s), ${packet.totals.shots} disparo(s).`,
  );

  addSectionTitle(ctx, 'Visitas registradas');
  const body = packet.visits.length
    ? packet.visits.flatMap(visitRows)
    : [['—', '—', '—', '—', '—', 'Nenhuma visita registrada no período', '—', '—']];
  addAutoTable(
    ctx,
    [['#', 'Data', 'Horário', 'Atividade', 'Calibre', 'Arma', 'Disparos', 'Munição']],
    body,
    {
      rowPageBreak: 'avoid',
      columnStyles: {
        0: { cellWidth: 8, halign: 'center' },
        1: { cellWidth: 20 },
        2: { cellWidth: 23 },
        3: { cellWidth: 22 },
        4: { cellWidth: 18 },
        5: { cellWidth: 43 },
        6: { cellWidth: 17, halign: 'right' },
        7: { cellWidth: 23, halign: 'center' },
      },
    },
  );

  if (packet.totalsByCaliber.length > 0) {
    addSectionTitle(ctx, 'Totais por calibre');
    addAutoTable(
      ctx,
      [['Calibre', 'Visitas', 'Disparos']],
      packet.totalsByCaliber.map((t) => [t.caliber, String(t.visits), String(t.shots)]),
      {
        columnStyles: {
          0: { cellWidth: 40 },
          1: { cellWidth: 25, halign: 'center' },
          2: { cellWidth: 25, halign: 'center' },
        },
      },
    );
  }

  ctx.cursorY += 4;
  ensureSpace(ctx, 40);
  addSectionTitle(ctx, 'Declaração');
  const c = packet.club;
  const sede =
    `${c.addressLine ?? '—'}${c.city ? ', ' + c.city : ''}${c.state ? '/' + c.state : ''}`;
  const single = packet.visits.length === 1;
  const decText =
    `O ${c.name}, inscrito no CNPJ sob o nº ${c.cnpj ?? '—'} e portador do Certificado de ` +
    `Registro nº ${c.crPj ?? '—'} expedido pelo Comando do Exército, com sede em ${sede}, ` +
    `DECLARA, para os devidos fins, que o(a) Sr.(a) ${v.fullName}, CPF nº ${fmtCpf(v.cpf)}, ` +
    (v.cr
      ? `titular do CR nº ${v.cr}${v.crExpiry ? ` (válido até ${fmtIsoDay(v.crExpiry)})` : ''}, `
      : '') +
    `na condição de VISITANTE (não associado), esteve em suas dependências ` +
    (single ? 'na data relacionada' : 'nas datas relacionadas') +
    ` no quadro acima, no período de ${periodLabel}, onde realizou prática de tiro desportivo ` +
    `nos calibres e quantidades de disparos ali indicados, sob a supervisão desta entidade. ` +
    `As informações têm respaldo nos registros de controle de acesso e de prática de tiro ` +
    `mantidos por esta entidade. Esta declaração não constitui comprovação de filiação ` +
    `nem de habitualidade.`;
  addParagraph(ctx, decText, { fontSize: 10 });

  ctx.cursorY += 4;
  addSignatureBlock(ctx);

  return finalizeReport(ctx);
}

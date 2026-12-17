import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { authMiddleware } from '../middleware/authMiddleware.js';
import { startOfYearUtc, endOfYearUtc, compareDateOnly, todayUtc } from '../lib/dateOnly.js';
import { createAuditLog } from '../services/auditService.js';
import { decryptSecret } from '../lib/secretCrypto.js';
import { signPdfWithCertificate } from '../lib/pdfSigning.js';
import type { SealAnchor } from '../lib/signatureSeal.js';

const router = Router();
router.use(authMiddleware);

// GET /api/documents/member/:id — Documents for a member
router.get('/member/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const memberId = req.params.id;
    if (req.user?.role !== 'ADMIN' && req.user?.role !== 'CASHIER' && req.user?.id !== memberId) {
      res.status(403).json({ success: false, error: 'Permissao negada' });
      return;
    }

    const documents = await prisma.memberDocument.findMany({
      where: { memberId },
      orderBy: { generatedAt: 'desc' },
      include: {
        generatedBy: { select: { id: true, fullName: true } },
      },
    });

    res.json({ success: true, data: documents });
  } catch (error) {
    console.error('Erro ao listar documentos:', error);
    res.status(500).json({ success: false, error: 'Erro ao listar documentos' });
  }
});

// GET /api/documents/declaration/filiation/:memberId
// Pacote { member, club } (mesmo shape de /api/reports/declaration-data) para o
// associado — ou admin — gerar a Declaracao de Filiacao no cliente
// (buildFiliacaoPdf). Permissao: ADMIN, CASHIER ou self. O reports/declaration-data e
// admin-only, por isso o associado precisa deste endpoint self-acessivel.
router.get('/declaration/filiation/:memberId', async (req: Request, res: Response): Promise<void> => {
  try {
    const memberId = req.params.memberId;
    if (req.user?.role !== 'ADMIN' && req.user?.role !== 'CASHIER' && req.user?.id !== memberId) {
      res.status(403).json({ success: false, error: 'Permissao negada' });
      return;
    }

    const [member, club] = await Promise.all([
      prisma.user.findUnique({
        where: { id: memberId },
        select: {
          id: true, fullName: true, cpf: true, email: true, phone: true,
          dateOfBirth: true, role: true, photoUrl: true,
          address: true, neighborhood: true, city: true, state: true, zipCode: true,
          rg: true, rgIssuer: true, nationality: true, naturality: true,
          fatherName: true, motherName: true, profession: true, maritalStatus: true,
          memberNumber: true, memberSince: true,
          cr: true, crLevel: true, crExpiry: true,
          annuityValidUntil: true, status: true, isActive: true,
        },
      }),
      prisma.clubSettings.findUnique({ where: { clubId: 'cbt-bahia' } }),
    ]);

    if (!member) {
      res.status(404).json({ success: false, error: 'Associado nao encontrado' });
      return;
    }
    if (!club) {
      res.status(500).json({ success: false, error: 'Configuracoes do clube nao encontradas' });
      return;
    }

    res.json({
      success: true,
      data: {
        member,
        club: {
          name: club.clubName,
          cnpj: club.cnpj,
          crPj: club.crPj,
          crPjIssueDate: club.crPjIssueDate,
          addressLine: club.addressLine,
          city: club.city,
          state: club.state,
          zipCode: club.zipCode,
          phone: club.phone,
          email: club.email,
          responsibleName: club.responsibleName,
          responsibleCpf: club.responsibleCpf,
          responsibleRole: club.responsibleRole,
          logoUrl: club.logoUrl,
        },
      },
    });
  } catch (error) {
    console.error('Erro ao montar pacote de filiacao:', error);
    res.status(500).json({ success: false, error: 'Erro ao montar pacote de filiacao' });
  }
});

// GET /api/documents/declaration/visits/:visitorId?from=YYYY-MM-DD&to=YYYY-MM-DD
// Pacote da Declaracao de Visita (visitante nao acumula habitualidade, entao
// le direto Visit + VisitDetail do periodo). Visitas de convidado de socio
// (isGuestVisit) ficam fora: o convidado nao tem cadastro proprio.
// Permissao: ADMIN ou CASHIER.
const visitDeclarationQuery = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

function parseIsoDateUtc(s: string): Date | null {
  const [y, m, d] = s.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date : null;
}

router.get('/declaration/visits/:visitorId', async (req: Request, res: Response): Promise<void> => {
  try {
    if (req.user?.role !== 'ADMIN' && req.user?.role !== 'CASHIER') {
      res.status(403).json({ success: false, error: 'Permissao negada' });
      return;
    }
    const q = visitDeclarationQuery.safeParse(req.query);
    const from = q.success ? parseIsoDateUtc(q.data.from) : null;
    const to = q.success ? parseIsoDateUtc(q.data.to) : null;
    if (!from || !to || compareDateOnly(from, to) > 0) {
      res.status(400).json({ success: false, error: 'Periodo invalido' });
      return;
    }

    const visitorId = req.params.visitorId;
    const [visitor, club] = await Promise.all([
      prisma.user.findUnique({
        where: { id: visitorId },
        select: {
          id: true, role: true, fullName: true, cpf: true, rg: true, rgIssuer: true,
          dateOfBirth: true, phone: true, address: true, neighborhood: true,
          city: true, state: true, zipCode: true, cr: true, crExpiry: true,
        },
      }),
      prisma.clubSettings.findUnique({ where: { clubId: 'cbt-bahia' } }),
    ]);

    if (!visitor || visitor.role !== 'VISITOR') {
      res.status(404).json({ success: false, error: 'Visitante nao encontrado' });
      return;
    }
    if (!club) {
      res.status(500).json({ success: false, error: 'Configuracoes do clube nao encontradas' });
      return;
    }

    const visits = await prisma.visit.findMany({
      where: {
        memberId: visitorId,
        isGuestVisit: false,
        visitDate: { gte: from, lte: to },
      },
      orderBy: [{ visitDate: 'asc' }, { checkInTime: 'asc' }],
      select: {
        id: true,
        visitDate: true,
        checkInTime: true,
        checkOutTime: true,
        activityType: true,
        instructorName: true,
        lane: { select: { number: true } },
        details: {
          orderBy: { createdAt: 'asc' },
          select: { caliber: true, firearmName: true, shotsFired: true, ammunitionType: true },
        },
      },
    });

    // Totais por calibre (visitas distintas + disparos).
    const byCaliber = new Map<string, { visits: Set<string>; shots: number }>();
    for (const v of visits) {
      for (const d of v.details) {
        const cur = byCaliber.get(d.caliber) ?? { visits: new Set<string>(), shots: 0 };
        cur.visits.add(v.id);
        cur.shots += d.shotsFired ?? 0;
        byCaliber.set(d.caliber, cur);
      }
    }
    const totalsByCaliber = Array.from(byCaliber.entries())
      .map(([caliber, t]) => ({ caliber, visits: t.visits.size, shots: t.shots }))
      .sort((a, b) => b.shots - a.shots);

    const { role: _role, ...visitorData } = visitor;
    res.json({
      success: true,
      data: {
        visitor: visitorData,
        club: {
          name: club.clubName,
          cnpj: club.cnpj,
          crPj: club.crPj,
          addressLine: club.addressLine,
          city: club.city,
          state: club.state,
          zipCode: club.zipCode,
          phone: club.phone,
          email: club.email,
          responsibleName: club.responsibleName,
          responsibleCpf: club.responsibleCpf,
          responsibleRole: club.responsibleRole,
        },
        period: { from: q.data!.from, to: q.data!.to },
        visits: visits.map((v) => ({
          id: v.id,
          visitDate: v.visitDate,
          checkInTime: v.checkInTime,
          checkOutTime: v.checkOutTime,
          activityType: v.activityType,
          instructorName: v.instructorName,
          laneNumber: v.lane?.number ?? null,
          details: v.details,
        })),
        totalsByCaliber,
        totals: {
          visits: visits.length,
          shots: visits.reduce((s, v) => s + v.details.reduce((a, d) => a + (d.shotsFired ?? 0), 0), 0),
        },
      },
    });
  } catch (error) {
    console.error('Erro ao montar declaracao de visita:', error);
    res.status(500).json({ success: false, error: 'Erro ao montar declaracao de visita' });
  }
});

// POST /api/documents/generate/membership-card/:memberId — Generate Membership Card data
router.post('/generate/membership-card/:memberId', async (req: Request, res: Response): Promise<void> => {
  try {
    const memberId = req.params.memberId;
    if (req.user?.role !== 'ADMIN' && req.user?.id !== memberId) {
      res.status(403).json({ success: false, error: 'Permissao negada' });
      return;
    }

    const member = await prisma.user.findUnique({ where: { id: memberId } });
    if (!member) {
      res.status(404).json({ success: false, error: 'Membro nao encontrado' });
      return;
    }

    const cardData = {
      memberName: member.fullName,
      cpf: member.cpf,
      memberNumber: member.memberNumber,
      cr: member.cr,
      crLevel: member.crLevel,
      memberSince: member.memberSince,
      annuityValidUntil: member.annuityValidUntil,
      photoUrl: member.photoUrl,
      clubName: 'Clube Baiano de Tiro',
      generatedAt: new Date().toISOString(),
    };

    const doc = await prisma.memberDocument.create({
      data: {
        memberId: member.id,
        documentType: 'MEMBERSHIP_CARD',
        title: `Carteira de Associado - ${member.fullName}`,
        generatedById: req.user!.id,
        templateData: cardData,
      },
    });

    res.status(201).json({ success: true, data: { ...doc, cardData } });
  } catch (error) {
    console.error('Erro ao gerar carteirinha:', error);
    res.status(500).json({ success: false, error: 'Erro ao gerar carteirinha' });
  }
});

// =====================================================
// GET /api/documents/declaration/habituality/:memberId?year=YYYY
// Retorna pacote completo para renderizar a Declaracao de Habitualidade
// (Anexo E da Portaria 166-COLOG/2023, alterada pela 260-COLOG/2025).
// Permissao: ADMIN, CASHIER ou self.
// =====================================================
router.get('/declaration/habituality/:memberId', async (req: Request, res: Response): Promise<void> => {
  try {
    const memberId = req.params.memberId;
    if (req.user?.role !== 'ADMIN' && req.user?.role !== 'CASHIER' && req.user?.id !== memberId) {
      res.status(403).json({ success: false, error: 'Permissao negada' });
      return;
    }

    const year = parseInt(req.query.year as string) || new Date().getFullYear();
    // Limites em UTC — activityDate e `@db.Date`. Em horario local o inicio
    // caia em 01/01 03:00Z e a declaracao perdia os treinos do dia 01/01.
    const startDate = startOfYearUtc(year);
    const endDate = endOfYearUtc(year);

    const [member, club, records] = await Promise.all([
      prisma.user.findUnique({
        where: { id: memberId },
        select: {
          id: true,
          fullName: true,
          cpf: true,
          dateOfBirth: true,
          address: true,
          city: true,
          state: true,
          zipCode: true,
          cr: true,
          crLevel: true,
          crExpiry: true,
          memberNumber: true,
          memberSince: true,
          annuityValidUntil: true,
        },
      }),
      prisma.clubSettings.findUnique({ where: { clubId: 'cbt-bahia' } }),
      prisma.habitualityRecord.findMany({
        where: {
          memberId,
          activityDate: { gte: startDate, lte: endDate },
        },
        orderBy: { activityDate: 'asc' },
        include: {
          event: { select: { id: true, title: true, eventType: true } },
          visit: {
            select: {
              id: true,
              visitDate: true,
              details: { select: { caliber: true, firearmName: true, shotsFired: true, ammunitionType: true, firearmOwnership: true, firearmSerial: true, firearmRegistrationId: true } },
            },
          },
        },
      }),
    ]);

    if (!member) {
      res.status(404).json({ success: false, error: 'Associado nao encontrado' });
      return;
    }
    if (!club) {
      res.status(500).json({ success: false, error: 'Configuracoes do clube nao encontradas' });
      return;
    }

    // Enriquecer cada registro com nome de arma + municao quando vinculado a uma visita.
    type ActivityRow = {
      date: Date;
      activityType: string;
      modality: string;
      caliber: string;
      firearmName: string | null;
      shotsFired: number | null;
      ammunitionType: string | null;
      firearmOwnership: string | null;
      firearmSerial: string | null;
      firearmRegistrationId: string | null;
      lines: Array<{
        firearmName: string | null;
        shotsFired: number | null;
        ammunitionType: string | null;
        firearmOwnership: string | null;
        firearmSerial: string | null;
        firearmRegistrationId: string | null;
      }>;
      eventTitle: string | null;
      source: 'EVENT' | 'VISIT' | 'MANUAL';
      recordId: string;
    };

    const activities: ActivityRow[] = records.map((r) => {
      // Best-effort: dentre os details da visita, casar pelo calibre.
      const matching = r.visit?.details.filter((d) => d.caliber === r.caliber) ?? [];
      const detail = matching[0];
      const source: ActivityRow['source'] = r.eventId ? 'EVENT' : r.visitId ? 'VISIT' : 'MANUAL';
      return {
        date: r.activityDate,
        activityType: r.activityType, // TRAINING ou COMPETITION
        modality: r.event?.title ?? (r.activityType === 'COMPETITION' ? 'Competicao' : 'Treinamento'),
        caliber: r.caliber,
        firearmName: detail?.firearmName ?? null,
        shotsFired: detail?.shotsFired ?? null,
        ammunitionType: detail?.ammunitionType ?? null,
        firearmOwnership: detail?.firearmOwnership ?? null,
        firearmSerial: detail?.firearmSerial ?? null,
        firearmRegistrationId: detail?.firearmRegistrationId ?? null,
        lines: matching.map((d) => ({
          firearmName: d.firearmName ?? null,
          shotsFired: d.shotsFired ?? null,
          ammunitionType: d.ammunitionType ?? null,
          firearmOwnership: d.firearmOwnership ?? null,
          firearmSerial: d.firearmSerial ?? null,
          firearmRegistrationId: d.firearmRegistrationId ?? null,
        })),
        eventTitle: r.event?.title ?? null,
        source,
        recordId: r.id,
      };
    });

    // Totais por calibre
    const byCaliberMap = new Map<string, number>();
    for (const a of activities) {
      byCaliberMap.set(a.caliber, (byCaliberMap.get(a.caliber) ?? 0) + 1);
    }
    const REQUIRED_PER_CALIBER = 8;
    const totalsByCaliber = Array.from(byCaliberMap.entries())
      .map(([caliber, count]) => ({
        caliber,
        count,
        required: REQUIRED_PER_CALIBER,
        compliant: count >= REQUIRED_PER_CALIBER,
      }))
      .sort((a, b) => b.count - a.count);

    const trainings = activities.filter((a) => a.activityType === 'TRAINING').length;
    const competitions = activities.filter((a) => a.activityType === 'COMPETITION').length;

    // Metas por nivel (Decreto 11.615/2023; aplicada por arma representativa,
    // aqui usamos como referencia agregada do periodo).
    const level = member.crLevel ?? 1;
    const crLevelTargets =
      level === 3
        ? { level: 3, requiredTrainings: 20, requiredCompetitions: 6 }
        : level === 2
        ? { level: 2, requiredTrainings: 12, requiredCompetitions: 4 }
        : { level: 1, requiredTrainings: 8, requiredCompetitions: 0 };

    res.json({
      success: true,
      data: {
        club: {
          name: club.clubName,
          cnpj: club.cnpj,
          crPj: club.crPj,
          addressLine: club.addressLine,
          city: club.city,
          state: club.state,
          zipCode: club.zipCode,
          phone: club.phone,
          email: club.email,
          responsibleName: club.responsibleName,
          responsibleCpf: club.responsibleCpf,
          responsibleRole: club.responsibleRole,
          logoUrl: club.logoUrl,
        },
        member: {
          fullName: member.fullName,
          cpf: member.cpf,
          dateOfBirth: member.dateOfBirth,
          addressLine: member.address,
          city: member.city,
          state: member.state,
          zipCode: member.zipCode,
          cr: member.cr,
          crLevel: member.crLevel,
          crExpiry: member.crExpiry,
          memberNumber: member.memberNumber,
          memberSince: member.memberSince,
          annuityValidUntil: member.annuityValidUntil,
        },
        period: {
          year,
          startDate: startDate.toISOString(),
          endDate: endDate.toISOString(),
        },
        activities,
        totalsByCaliber,
        totals: {
          trainings,
          competitions,
          total: activities.length,
        },
        crLevelTargets,
      },
    });
  } catch (error) {
    console.error('Erro ao montar pacote da declaracao:', error);
    res.status(500).json({ success: false, error: 'Erro ao montar pacote da declaracao' });
  }
});

// =====================================================
// POST /api/documents/sign — assina digitalmente um PDF ja gerado no
// cliente, usando o certificado A1 configurado em ClubDigitalSignature
// (assinatura PKCS#7/ICP-Brasil real, via @signpdf + node-forge — sem
// nenhum custo/servico pago). Qualquer usuario autenticado pode chamar
// (associados assinam suas proprias declaracoes em /portal/documentos),
// mas TODA chamada gera AuditLog com hash sha256 do PDF original, para
// rastreabilidade — o texto do documento em si nunca e guardado.
//
// A chave privada e a senha do certificado NUNCA saem do backend: o
// cliente so envia o PDF pronto e recebe de volta o PDF assinado.
// =====================================================
const signPdfSchema = z.object({
  // base64 puro do PDF gerado no navegador (sem prefixo data:...;base64,).
  pdfData: z.string().min(1, 'PDF vazio'),
  documentLabel: z.string().max(200).optional(),
  // Espaco da rubrica reservado pelo gerador (mm, a partir do topo-esquerda
  // da pagina). Opcional: sem ele o selo sai no rodape.
  anchor: z
    .object({
      page: z.number().int().min(1).max(500),
      xMm: z.number().min(0).max(1000),
      yMm: z.number().min(0).max(1000),
      wMm: z.number().min(5).max(1000),
      hMm: z.number().min(5).max(1000),
    })
    .optional(),
});

router.post('/sign', async (req: Request, res: Response): Promise<void> => {
  try {
    const data = signPdfSchema.parse(req.body);

    const cert = await prisma.clubDigitalSignature.findUnique({ where: { clubId: 'cbt-bahia' } });
    if (!cert) {
      res.status(404).json({ success: false, error: 'Nenhuma assinatura digital configurada' });
      return;
    }
    // Comparacao so por dia de calendario: `validUntil` e uma coluna @db.Date
    // (meia-noite UTC), entao comparar com o instante atual barraria o
    // certificado durante todo o seu ultimo dia de validade — mesmo bug que
    // ja foi corrigido no ciclo de anuidade (ver lib/annuityCycle.ts).
    if (cert.validUntil && compareDateOnly(cert.validUntil, todayUtc()) < 0) {
      res.status(400).json({
        success: false,
        error: `Certificado de assinatura vencido em ${cert.validUntil.toISOString().slice(0, 10)} — anexe um novo em Dados do Clube.`,
      });
      return;
    }

    const pdfBytes = Buffer.from(data.pdfData, 'base64');
    const p12Buffer = Buffer.from(cert.fileData, 'base64');
    const password = decryptSecret(cert.passwordEncrypted);

    // Zod valida os campos, mas o tsconfig sem `strict` infere o objeto com
    // props opcionais — normaliza para o shape exigido por SealAnchor.
    const a = data.anchor;
    const anchor: SealAnchor | null =
      a && a.page != null && a.xMm != null && a.yMm != null && a.wMm != null && a.hMm != null
        ? { page: a.page, xMm: a.xMm, yMm: a.yMm, wMm: a.wMm, hMm: a.hMm }
        : null;

    const signed = await signPdfWithCertificate(pdfBytes, p12Buffer, password, {
      signerName: cert.holderName || cert.uploadedByEmail,
      reason: 'Documento assinado digitalmente pelo clube',
      anchor: anchor,
    });

    // Auditoria: nunca guarda o PDF em si — so um hash pra rastreabilidade
    // em caso de disputa sobre o conteudo assinado.
    const hash = crypto.createHash('sha256').update(pdfBytes).digest('hex');
    await createAuditLog({
      performedById: req.user!.id,
      action: 'CREATE',
      entityType: 'DigitalSignatureUse',
      description: `PDF assinado digitalmente${data.documentLabel ? ` (${data.documentLabel})` : ''}`,
      newData: { documentLabel: data.documentLabel ?? null, sha256: hash, sizeBytes: pdfBytes.length },
      ipAddress: req.ip,
    });

    res.json({ success: true, data: { signedPdfData: signed.toString('base64') } });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ success: false, error: error.errors[0].message });
      return;
    }
    console.error('[DOCUMENTS] Erro ao assinar PDF:', error);
    res.status(500).json({ success: false, error: 'Erro ao assinar documento' });
  }
});

export default router;

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, CheckCircle2, Download, FileSpreadsheet, Loader2, XCircle } from 'lucide-react';
import PageHeader from '@/components/shared/PageHeader';
import PfLegalGroupReview from '@/components/admin/PfLegalGroupReview';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { formatCalendarDate } from '@/lib/dateOnly';
import { reportsService, type PfDpaBaseReport, type PfPendingGroup } from '@/services/reportsService';

// =====================================================
// Envio PF — CSV de habitualidade para o DPA Base (Policia Federal).
// O backend devolve as linhas ja no layout oficial; aqui so montamos o
// arquivo (UTF-8 sem BOM, virgula, tudo entre aspas) e mostramos o que
// ficou de fora para a equipe corrigir o cadastro antes de enviar.
// =====================================================

const DPA_GUIDE_URL = 'https://www.gov.br/pf/pt-br/assuntos/armas/dpa-base-2013-guia-rapido-2013-entidade-de-tiro';

function previousMonth(): string {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const names = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  return `${names[m - 1]} de ${y}`;
}

function buildCsv(header: string[], rows: string[][]): string {
  // Valores ja vem limpos do backend (sem apostrofo/aspas); a limpeza aqui e
  // so uma segunda barreira para o formato nunca quebrar.
  const q = (v: string) => `"${String(v ?? '').replace(/['"]/g, '')}"`;
  return [header, ...rows].map((r) => r.map(q).join(',')).join('\r\n') + '\r\n';
}

function downloadCsv(content: string, filename: string) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const Stat = ({ label, value, tone }: { label: string; value: number; tone?: 'ok' | 'warn' | 'muted' }) => (
  <div className="bg-card border border-border rounded-lg p-4">
    <p className="text-xs font-tactical text-muted-foreground">{label}</p>
    <p
      className={`text-2xl font-military font-bold ${
        tone === 'ok' ? 'text-green-700 dark:text-green-400' : tone === 'warn' ? 'text-amber-700 dark:text-amber-400' : 'text-foreground'
      }`}
    >
      {value}
    </p>
  </div>
);

// Aba do cadastro do socio onde cada pendencia se corrige.
function fixTab(reasons: string[]): string {
  if (reasons.some((r) => r.startsWith('Arma não vinculada') || r.startsWith('Arma de terceiro'))) return 'habitualidade';
  if (reasons.some((r) => r.startsWith('Arma'))) return 'armas';
  return 'dados';
}

const GroupTable = ({ groups, kind }: { groups: PfPendingGroup[]; kind: 'pending' | 'warning' }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-sm font-tactical">
      <thead>
        <tr className="text-left text-xs text-muted-foreground border-b border-border">
          <th className="py-2 pr-3">Sócio</th>
          <th className="py-2 pr-3">Arma</th>
          <th className="py-2 pr-3">{kind === 'pending' ? 'O que falta' : 'Aviso'}</th>
          <th className="py-2 pr-3 text-right">Práticas</th>
          <th className="py-2">Datas</th>
        </tr>
      </thead>
      <tbody>
        {groups.map((g, i) => (
          <tr key={i} className="border-b border-border/60 align-top">
            <td className="py-2 pr-3">
              <Link to={`/admin/associados/${g.member.id}?tab=${fixTab(g.reasons)}`} className="text-cbt-orange hover:underline">
                {g.member.fullName}
              </Link>
              {g.member.memberNumber && <span className="text-muted-foreground"> · nº {g.member.memberNumber}</span>}
            </td>
            <td className="py-2 pr-3">{g.firearm}</td>
            <td className="py-2 pr-3">
              <ul className="space-y-0.5">
                {g.reasons.map((r) => (
                  <li key={r}>
                    {r}
                    {r.startsWith('Arma sem grupo legal') && g.suggestedLegalGroup && (
                      <span className="text-muted-foreground"> (sugestão: {g.suggestedLegalGroup})</span>
                    )}
                  </li>
                ))}
              </ul>
            </td>
            <td className="py-2 pr-3 text-right">{g.count}</td>
            <td className="py-2 whitespace-nowrap text-muted-foreground">
              {formatCalendarDate(g.firstDate)}
              {g.lastDate !== g.firstDate && ` a ${formatCalendarDate(g.lastDate)}`}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const PfDpaBasePage = () => {
  const { toast } = useToast();
  const [month, setMonth] = useState(previousMonth);
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<PfDpaBaseReport | null>(null);

  const generate = async () => {
    setLoading(true);
    try {
      setReport(await reportsService.pfDpaBase(month));
    } catch (err: any) {
      setReport(null);
      toast({ variant: 'destructive', title: 'Erro ao gerar', description: err?.response?.data?.error || 'Falha ao montar o arquivo' });
    } finally {
      setLoading(false);
    }
  };

  const blocked = !!report && report.clubErrors.length > 0;
  const canDownload = !!report && !blocked && report.rows.length > 0;

  const handleDownload = () => {
    if (!report || !canDownload) return;
    downloadCsv(buildCsv(report.header, report.rows), `habitualidade-PF-CBT-${report.month}.csv`);
  };

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto space-y-6">
      <Link
        to="/admin/relatorios"
        className="inline-flex items-center gap-1 text-sm font-tactical text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft size={14} /> Relatórios
      </Link>
      <PageHeader
        title="Envio PF (DPA Base)"
        description={
          <>
            Arquivo mensal de habitualidade para a Polícia Federal, no layout oficial do DPA Base (CSV).{' '}
            <a href={DPA_GUIDE_URL} target="_blank" rel="noreferrer" className="text-cbt-orange hover:underline">
              Guia da PF
            </a>
          </>
        }
      />

      <div className="bg-card border border-border rounded-lg p-5 flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-xs font-tactical text-muted-foreground mb-1">Mês das práticas</label>
          <Input type="month" value={month} onChange={(e) => { setMonth(e.target.value); setReport(null); }} className="bg-muted border-border w-48" />
        </div>
        <Button onClick={generate} disabled={loading || !month} className="bg-cbt-orange hover:bg-cbt-orange/90 text-foreground font-tactical">
          {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <FileSpreadsheet className="h-4 w-4 mr-2" />}
          Gerar
        </Button>
        {report && (
          <Button onClick={handleDownload} disabled={!canDownload} variant="outline" className="font-tactical">
            <Download className="h-4 w-4 mr-2" />
            Baixar CSV ({report.rows.length} {report.rows.length === 1 ? 'prática' : 'práticas'})
          </Button>
        )}
      </div>

      {report && (
        <>
          {blocked && (
            <div className="border border-red-500/40 bg-red-500/10 rounded-lg p-4 text-sm font-tactical">
              <p className="font-semibold flex items-center gap-2 text-red-700 dark:text-red-400">
                <XCircle className="h-4 w-4" /> Dados do clube incompletos — o arquivo não pode ser gerado
              </p>
              <ul className="list-disc ml-6 mt-2">
                {report.clubErrors.map((e) => <li key={e}>{e}</li>)}
              </ul>
              <Link to="/admin/dados-clube" className="text-cbt-orange hover:underline inline-block mt-2">
                Corrigir em Dados do Clube →
              </Link>
            </div>
          )}

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Stat label={`Práticas em ${monthLabel(report.month)}`} value={report.stats.totalPractices} />
            <Stat label="No arquivo" value={report.stats.exported} tone="ok" />
            <Stat label="Pendentes (fora do arquivo)" value={report.stats.pending} tone={report.stats.pending ? 'warn' : 'muted'} />
            <Stat label="Visitantes/convidados (não entram)" value={report.stats.skippedVisitors + report.stats.skippedGuestVisits} tone="muted" />
          </div>

          {report.stats.totalPractices === 0 && (
            <p className="text-sm font-tactical text-muted-foreground">Nenhuma prática registrada neste mês.</p>
          )}

          {!blocked && report.rows.length > 0 && report.pending.length === 0 && (
            <p className="text-sm font-tactical flex items-center gap-2 text-green-700 dark:text-green-400">
              <CheckCircle2 className="h-4 w-4" /> Todas as práticas dos sócios estão no arquivo.
            </p>
          )}

          {report.pending.length > 0 && (
            <div className="bg-card/50 border border-border rounded-lg p-5">
              <h3 className="font-military font-bold text-foreground flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-amber-600" /> Pendências — práticas que NÃO foram para o arquivo
              </h3>
              <p className="text-xs font-tactical text-muted-foreground mt-1 mb-3">
                Clique no sócio para abrir a aba onde se corrige: Dados (CR), Armas (cadastro da arma) ou Habitualidade (editar o registro e marcar a arma própria usada). Depois clique em Gerar de novo. Linha incompleta pode fazer a PF recusar o arquivo inteiro, por isso fica de fora.
              </p>
              <GroupTable groups={report.pending} kind="pending" />
            </div>
          )}

          {report.warnings.length > 0 && (
            <div className="bg-card/50 border border-border rounded-lg p-5">
              <h3 className="font-military font-bold text-foreground">Avisos — foram para o arquivo, mas vale conferir</h3>
              <p className="text-xs font-tactical text-muted-foreground mt-1 mb-3">
                Ex.: arma sem nº do CRAF (o campo vai vazio).
              </p>
              <GroupTable groups={report.warnings} kind="warning" />
            </div>
          )}

          <div className="text-xs font-tactical text-muted-foreground border border-border rounded-lg p-4 space-y-1">
            <p className="font-semibold text-foreground">Como enviar</p>
            <p>1. Baixe o CSV. 2. Entre no DPA Base com a conta gov.br do clube. 3. Em “Carga de arquivo de habitualidade”, arraste o arquivo ou clique em “Escolher Arquivo”.</p>
            <p>Não abra e salve o arquivo no Excel antes de enviar: ele muda o formato (separador, aspas e codificação).</p>
            <p>Gere cada mês uma única vez depois de corrigir as pendências; reenviar o mesmo mês pode duplicar registros na PF.</p>
          </div>
        </>
      )}

      <div className="bg-card/50 border border-border rounded-lg p-5">
        <h3 className="font-military font-bold text-foreground">Grupo legal das armas (campo GRUPO_ARMA)</h3>
        <p className="text-xs font-tactical text-muted-foreground mt-1 mb-3">
          Arma sem grupo legal não entra no arquivo. Confira, marque e salve várias de uma vez.
        </p>
        <PfLegalGroupReview onSaved={() => { if (report) generate(); }} />
      </div>
    </div>
  );
};

export default PfDpaBasePage;

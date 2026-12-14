import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, CheckCircle2, ChevronDown, Download, Loader2 } from 'lucide-react';
import PageHeader from '@/components/shared/PageHeader';
import PfLegalGroupReview from '@/components/admin/PfLegalGroupReview';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { reportsService, type PfDpaBaseReport } from '@/services/reportsService';

// =====================================================
// Envio PF — CSV de habitualidade para o DPA Base (Policia Federal).
// Um clique: o backend monta as linhas com o que o sistema tem (acervo do
// socio, senao o registro do tiro) e o navegador ja baixa o arquivo
// (UTF-8 sem BOM, virgula, tudo entre aspas). O resto da tela e so
// informativo: nada aqui impede o download.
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

const fileName = (month: string) => `habitualidade-PF-CBT-${month}.csv`;

const Details = ({ title, children }: { title: React.ReactNode; children: React.ReactNode }) => (
  <details className="group bg-card/50 border border-border rounded-lg">
    <summary className="cursor-pointer list-none p-4 flex items-center justify-between gap-2 font-tactical text-sm text-foreground">
      <span>{title}</span>
      <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
    </summary>
    <div className="px-4 pb-4">{children}</div>
  </details>
);

const PfDpaBasePage = () => {
  const { toast } = useToast();
  const [month, setMonth] = useState(previousMonth);
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<PfDpaBaseReport | null>(null);

  const download = (r: PfDpaBaseReport) => downloadCsv(buildCsv(r.header, r.rows), fileName(r.month));

  const generate = async () => {
    setLoading(true);
    try {
      const r = await reportsService.pfDpaBase(month);
      setReport(r);
      if (r.rows.length > 0) download(r);
    } catch (err: any) {
      setReport(null);
      toast({ variant: 'destructive', title: 'Erro ao gerar', description: err?.response?.data?.error || 'Falha ao montar o arquivo' });
    } finally {
      setLoading(false);
    }
  };

  const outside = report ? report.stats.skippedVisitors + report.stats.skippedGuestVisits : 0;
  const noShots = report?.stats.skippedNoShots ?? 0;

  return (
    <div className="p-4 md:p-6 max-w-4xl mx-auto space-y-6">
      <Link
        to="/admin/relatorios"
        className="inline-flex items-center gap-1 text-sm font-tactical text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft size={14} /> Relatórios
      </Link>
      <PageHeader
        title="Envio PF (DPA Base)"
        description="Arquivo mensal de habitualidade para enviar à Polícia Federal. Escolha o mês e clique em Gerar: o arquivo é montado com os dados do sistema e baixado na hora."
      />

      <div className="bg-card border border-border rounded-lg p-5 flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-xs font-tactical text-muted-foreground mb-1">Mês</label>
          <Input
            type="month"
            value={month}
            onChange={(e) => { setMonth(e.target.value); setReport(null); }}
            className="bg-muted border-border w-48"
          />
        </div>
        <Button onClick={generate} disabled={loading || !month} className="bg-cbt-orange hover:bg-cbt-orange/90 text-foreground font-tactical">
          {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Download className="h-4 w-4 mr-2" />}
          Gerar e baixar arquivo
        </Button>
      </div>

      {report && (
        <>
          {report.rows.length > 0 ? (
            <div className="border border-green-600/40 bg-green-600/10 rounded-lg p-4 font-tactical text-sm space-y-2">
              <p className="font-semibold flex items-center gap-2 text-green-700 dark:text-green-400">
                <CheckCircle2 className="h-4 w-4" />
                Arquivo baixado: {report.rows.length} {report.rows.length === 1 ? 'prática' : 'práticas'} de {monthLabel(report.month)}
              </p>
              <p className="text-muted-foreground">
                {fileName(report.month)} ·{' '}
                <button type="button" onClick={() => download(report)} className="text-cbt-orange hover:underline">
                  baixar de novo
                </button>
              </p>
            </div>
          ) : (
            <p className="text-sm font-tactical text-muted-foreground">
              Nenhuma prática de sócio registrada em {monthLabel(report.month)}: não há arquivo para enviar.
            </p>
          )}

          <div className="text-sm font-tactical border border-border rounded-lg p-4 space-y-1">
            <p className="font-semibold text-foreground">Como enviar</p>
            <ol className="list-decimal ml-5 text-muted-foreground space-y-0.5">
              <li>Entre no DPA Base com a conta gov.br do clube.</li>
              <li>Em “Carga de arquivo de habitualidade”, envie o arquivo baixado.</li>
            </ol>
            <p className="text-xs text-muted-foreground pt-1">
              Não abra nem salve o arquivo no Excel antes de enviar (ele muda o formato). Envie cada mês uma vez só.{' '}
              <a href={DPA_GUIDE_URL} target="_blank" rel="noreferrer" className="text-cbt-orange hover:underline">
                Guia da PF
              </a>
            </p>
          </div>

          {report.excluded.length > 0 && (
            <div className="border border-amber-500/40 bg-amber-500/10 rounded-lg p-4 font-tactical text-sm">
              <p className="font-semibold flex items-center gap-2 text-amber-700 dark:text-amber-400">
                <AlertTriangle className="h-4 w-4" />
                {report.stats.excluded} {report.stats.excluded === 1 ? 'prática ficou' : 'práticas ficaram'} fora do arquivo
              </p>
              <p className="text-muted-foreground mt-1 mb-2">
                O CPF no cadastro destes sócios está errado. Corrija o CPF e gere de novo, ou envie estes no mês seguinte.
              </p>
              <ul className="space-y-0.5">
                {report.excluded.map((g) => (
                  <li key={`${g.member.id}-${g.reason}`}>
                    <Link to={`/admin/associados/${g.member.id}?tab=dados`} className="text-cbt-orange hover:underline">
                      {g.member.fullName}
                    </Link>
                    <span className="text-muted-foreground">
                      {' '}· {g.reason} · {g.count} {g.count === 1 ? 'prática' : 'práticas'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {(report.blankFields.length > 0 || report.clubMissing.length > 0 || outside > 0 || noShots > 0) && (
            <Details title="Detalhes do arquivo (opcional)">
              <div className="space-y-3 text-sm font-tactical text-muted-foreground">
                {report.clubMissing.length > 0 && (
                  <p>
                    Dados do clube que foram em branco: {report.clubMissing.join(', ')}.{' '}
                    <Link to="/admin/dados-clube" className="text-cbt-orange hover:underline">Preencher em Dados do Clube</Link>
                  </p>
                )}
                {report.blankFields.length > 0 && (
                  <div>
                    <p className="mb-1">Campos que o sistema ainda não tem e foram em branco:</p>
                    <ul className="list-disc ml-5">
                      {report.blankFields.map((b) => (
                        <li key={b.field}>
                          {b.field}: {b.count} {b.count === 1 ? 'prática' : 'práticas'}
                        </li>
                      ))}
                    </ul>
                    <p className="text-xs mt-1">Completar o acervo do sócio (aba Armas) preenche esses campos nos próximos meses.</p>
                  </div>
                )}
                {outside > 0 && <p>Visitantes e visitas de convidado não entram ({outside}).</p>}
                {noShots > 0 && <p>Registros com zero disparos não entram ({noShots}).</p>}
              </div>
            </Details>
          )}
        </>
      )}

      <Details title="Grupo legal das armas do acervo (opcional)">
        <p className="text-xs font-tactical text-muted-foreground mb-3">
          O arquivo já usa o grupo pelo calibre automaticamente. Aqui dá para confirmar e gravar no cadastro das armas.
        </p>
        <PfLegalGroupReview onSaved={() => {}} />
      </Details>
    </div>
  );
};

export default PfDpaBasePage;

import { useCallback, useEffect, useState } from 'react';
import { Loader2, Plus, UserCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import ShotEntryDialog from '@/components/admin/ShotEntryDialog';
import { useToast } from '@/hooks/use-toast';
import { formatCalendarDate } from '@/lib/dateOnly';
import api from '@/services/api';
import { createVisit } from '@/services/visitsService';

// =====================================================
// VisitorVisitsSection — "habitualidade" do visitante
//
// Visitante nao acumula habitualidade: na Habitualidade Manual, quando a
// pessoa escolhida e visitante, mostramos as VISITAS dele (o que sai na
// Declaracao de Visita) e o lancamento retroativo vira "Nova visita"
// (data + entrada/saida) seguido do registro de tiros.
// =====================================================

interface VisitRow {
  id: string;
  visitDate: string;
  checkInTime: string;
  checkOutTime: string | null;
  activityType: 'TRAINING' | 'COMPETITION' | null;
  details?: Array<{ shotsFired: number; caliber: string; firearmName: string | null }>;
}

// Hora "HH:MM" no fuso da Bahia (UTC-3, sem horario de verao).
function timeBahia(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(new Date(iso).getTime() - 3 * 3600 * 1000);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

function localIsoDate(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

interface Props {
  visitorId: string;
  visitorName: string;
}

const VisitorVisitsSection = ({ visitorId, visitorName }: Props) => {
  const { toast } = useToast();
  const [visits, setVisits] = useState<VisitRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [shotVisit, setShotVisit] = useState<VisitRow | null>(null);

  const [newOpen, setNewOpen] = useState(false);
  const [date, setDate] = useState(localIsoDate());
  const [checkIn, setCheckIn] = useState('09:00');
  const [checkOut, setCheckOut] = useState('10:00');
  const [activityType, setActivityType] = useState<'TRAINING' | 'COMPETITION'>('TRAINING');
  const [saving, setSaving] = useState(false);

  const fetchVisits = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/api/visits', { params: { memberId: visitorId, limit: 100 } });
      setVisits(res.data?.success ? res.data.data || [] : []);
    } catch {
      setVisits([]);
    }
    setLoading(false);
  }, [visitorId]);

  useEffect(() => {
    fetchVisits();
  }, [fetchVisits]);

  const openNew = () => {
    setDate(localIsoDate());
    setCheckIn('09:00');
    setCheckOut('10:00');
    setActivityType('TRAINING');
    setNewOpen(true);
  };

  const handleCreate = async () => {
    if (!date || !checkIn) {
      toast({ variant: 'destructive', title: 'Informe a data e a hora de entrada' });
      return;
    }
    if (date > localIsoDate()) {
      toast({ variant: 'destructive', title: 'A data não pode ser no futuro' });
      return;
    }
    if (checkOut && checkOut <= checkIn) {
      toast({ variant: 'destructive', title: 'A saída deve ser depois da entrada' });
      return;
    }
    setSaving(true);
    const result = await createVisit({
      memberId: visitorId,
      visitDate: date,
      checkInTime: `${date}T${checkIn}:00-03:00`,
      // Sem saida informada, fecha 1 minuto depois: visita retroativa nunca
      // pode ficar "em andamento" no painel de presentes.
      checkOutTime: checkOut
        ? `${date}T${checkOut}:00-03:00`
        : new Date(new Date(`${date}T${checkIn}:00-03:00`).getTime() + 60_000).toISOString(),
      activityType,
      notes: 'Lançamento retroativo (Habitualidade Manual)',
    });
    setSaving(false);
    if (!result.success || !result.data) {
      toast({ variant: 'destructive', title: 'Erro ao lançar visita', description: result.error });
      return;
    }
    setNewOpen(false);
    toast({ title: 'Visita lançada', description: 'Agora registre os tiros dessa visita.' });
    await fetchVisits();
    // Ja abre o registro de tiros da visita recem-criada.
    setShotVisit({
      id: result.data.id,
      visitDate: date,
      checkInTime: result.data.checkInTime as unknown as string,
      checkOutTime: null,
      activityType,
    });
  };

  return (
    <div className="bg-card/50 border border-border rounded-lg p-6">
      <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
        <div>
          <h3 className="text-lg font-military font-bold text-foreground tracking-wide flex items-center gap-2">
            <UserCheck className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            Visitas — {visitorName}
          </h3>
          <p className="text-xs font-tactical text-muted-foreground/80 mt-1">
            Visitante não acumula habitualidade: aqui ficam as visitas e os tiros, que saem na Declaração de Visita.
          </p>
        </div>
        <Button
          type="button"
          onClick={openNew}
          className="bg-cbt-orange hover:bg-cbt-orange/90 text-foreground font-tactical font-bold"
        >
          <Plus className="h-4 w-4 mr-1" />
          Nova visita
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="h-5 w-5 animate-spin text-cbt-orange" />
        </div>
      ) : visits.length === 0 ? (
        <div className="py-8 text-center text-muted-foreground/80 font-tactical text-sm">
          Nenhuma visita registrada para este visitante ainda.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="border-border hover:bg-transparent">
                <TableHead className="text-muted-foreground font-tactical">Data</TableHead>
                <TableHead className="text-muted-foreground font-tactical">Horário</TableHead>
                <TableHead className="text-muted-foreground font-tactical">Calibre / Arma</TableHead>
                <TableHead className="text-muted-foreground font-tactical text-right">Tiros</TableHead>
                <TableHead className="text-muted-foreground font-tactical text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visits.map((v) => {
                const details = v.details ?? [];
                const shots = details.reduce((s, d) => s + (d.shotsFired ?? 0), 0);
                return (
                  <TableRow key={v.id} className="border-border hover:bg-muted/50">
                    <TableCell className="text-foreground/90 text-sm whitespace-nowrap">
                      {formatCalendarDate(v.visitDate)}
                    </TableCell>
                    <TableCell className="text-foreground/85 text-sm whitespace-nowrap">
                      {timeBahia(v.checkInTime)}
                      {v.checkOutTime ? ` – ${timeBahia(v.checkOutTime)}` : ''}
                    </TableCell>
                    <TableCell className="text-foreground/85 text-sm">
                      {details.length === 0
                        ? <span className="text-amber-700 dark:text-amber-400">Sem tiros lançados</span>
                        : details.map((d, i) => (
                            <span key={i} className="block">
                              {d.caliber}{d.firearmName ? ` · ${d.firearmName}` : ''} — {d.shotsFired}
                            </span>
                          ))}
                    </TableCell>
                    <TableCell className="text-foreground/85 text-sm text-right">{shots || '—'}</TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setShotVisit(v)}
                        className="bg-muted border-border text-foreground/85 hover:bg-secondary hover:text-foreground font-tactical"
                      >
                        {shots > 0 ? 'Editar tiros' : 'Lançar tiros'}
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Nova visita retroativa */}
      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-military tracking-wide">Nova visita</DialogTitle>
            <DialogDescription className="font-tactical">
              Lançamento retroativo para {visitorName}. Depois de salvar, você registra os tiros.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label className="font-tactical">Data da visita *</Label>
              <Input type="date" value={date} max={localIsoDate()} onChange={(e) => setDate(e.target.value)} className="mt-1" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="font-tactical">Entrada *</Label>
                <Input type="time" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} className="mt-1" />
              </div>
              <div>
                <Label className="font-tactical">Saída</Label>
                <Input type="time" value={checkOut} onChange={(e) => setCheckOut(e.target.value)} className="mt-1" />
              </div>
            </div>
            <div>
              <Label className="font-tactical">Atividade</Label>
              <div className="grid grid-cols-2 gap-2 mt-1">
                {(['TRAINING', 'COMPETITION'] as const).map((t) => (
                  <Button
                    key={t}
                    type="button"
                    variant="outline"
                    onClick={() => setActivityType(t)}
                    className={
                      activityType === t
                        ? 'border-cbt-orange bg-cbt-orange/10 text-cbt-orange font-tactical'
                        : 'font-tactical'
                    }
                  >
                    {t === 'TRAINING' ? 'Treino' : 'Competição'}
                  </Button>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setNewOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleCreate}
              disabled={saving}
              className="bg-cbt-orange hover:bg-cbt-orange/90 text-foreground font-tactical font-bold"
            >
              {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Salvar e lançar tiros
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ShotEntryDialog
        visitId={shotVisit?.id ?? null}
        memberId={visitorId}
        memberName={visitorName}
        initialActivityType={shotVisit?.activityType ?? null}
        open={!!shotVisit}
        onOpenChange={(open) => !open && setShotVisit(null)}
        onSaved={fetchVisits}
      />
    </div>
  );
};

export default VisitorVisitsSection;

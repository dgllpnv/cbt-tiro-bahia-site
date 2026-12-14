import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { matchesSearch } from '@/lib/searchText';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { FIREARM_CATEGORIES } from '@/lib/firearmsCatalog';
import { PF_LEGAL_GROUPS, PF_LEGAL_GROUP_LABELS, type PfLegalGroup } from '@/lib/pfLegalGroups';
import {
  listFirearmsMissingLegalGroup,
  saveLegalGroupsBulk,
  type FirearmMissingLegalGroup,
} from '@/services/memberFirearmsService';

// =====================================================
// Conferencia em lote do grupo legal (campo GRUPO_ARMA do CSV da PF).
// A lista vem com a sugestao pelo tipo+calibre ja escolhida no select, mas
// NADA e marcado nem gravado sozinho: a pessoa confere (de preferencia no
// CRAF), marca as linhas e salva. Arma sem grupo = pratica fora do arquivo.
// =====================================================

interface Props {
  /** Chamado depois de salvar, para a pagina gerar o arquivo de novo. */
  onSaved?: () => void;
}

const PfLegalGroupReview = ({ onSaved }: Props) => {
  const { toast } = useToast();
  const [items, setItems] = useState<FirearmMissingLegalGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState('');
  const [chosen, setChosen] = useState<Record<string, '' | PfLegalGroup>>({});
  const [checked, setChecked] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    setLoading(true);
    const res = await listFirearmsMissingLegalGroup();
    if (res.success) {
      setItems(res.data);
      setChosen(Object.fromEntries(res.data.map((f) => [f.id, f.suggestedLegalGroup ?? ''])));
      setChecked({});
    } else {
      toast({ variant: 'destructive', title: 'Erro', description: res.error });
    }
    setLoading(false);
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return items;
    return items.filter((f) =>
      matchesSearch(q, f.member.fullName, f.member.memberNumber, f.brand, f.model, f.caliber),
    );
  }, [items, filter]);

  const selected = items.filter((f) => checked[f.id] && chosen[f.id]);

  const markAllVisibleWithGroup = () => {
    setChecked((prev) => {
      const next = { ...prev };
      for (const f of visible) if (chosen[f.id]) next[f.id] = true;
      return next;
    });
  };

  const save = async () => {
    if (selected.length === 0) return;
    setSaving(true);
    const res = await saveLegalGroupsBulk(selected.map((f) => ({ id: f.id, legalGroup: chosen[f.id] as PfLegalGroup })));
    setSaving(false);
    if (res.success) {
      toast({ title: `Grupo legal salvo em ${res.updated} arma(s)` });
      await load();
      onSaved?.();
    } else {
      toast({ variant: 'destructive', title: 'Erro ao salvar', description: res.error });
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-6">
        <Loader2 className="h-5 w-5 animate-spin text-cbt-orange" />
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <p className="text-sm font-tactical flex items-center gap-2 text-green-700 dark:text-green-400">
        <ShieldCheck className="h-4 w-4" /> Todas as armas do acervo têm grupo legal definido.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filtrar por sócio, marca, modelo ou calibre"
          className="bg-muted border-border max-w-sm"
        />
        <Button type="button" variant="outline" className="font-tactical" onClick={markAllVisibleWithGroup}>
          Marcar as visíveis com grupo escolhido
        </Button>
        <Button
          type="button"
          onClick={save}
          disabled={saving || selected.length === 0}
          className="bg-cbt-orange hover:bg-cbt-orange/90 text-foreground font-tactical"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
          Salvar {selected.length} marcada(s)
        </Button>
      </div>

      <div className="overflow-x-auto max-h-[480px] overflow-y-auto border border-border rounded-md">
        <table className="w-full text-sm font-tactical">
          <thead className="sticky top-0 bg-card">
            <tr className="text-left text-xs text-muted-foreground border-b border-border">
              <th className="py-2 px-2 w-8" />
              <th className="py-2 pr-3">Sócio</th>
              <th className="py-2 pr-3">Arma</th>
              <th className="py-2 pr-3">Grupo legal</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((f) => (
              <tr key={f.id} className="border-b border-border/60">
                <td className="py-1.5 px-2">
                  <input
                    type="checkbox"
                    aria-label="Confirmar grupo"
                    checked={!!checked[f.id]}
                    disabled={!chosen[f.id]}
                    onChange={(e) => setChecked((p) => ({ ...p, [f.id]: e.target.checked }))}
                  />
                </td>
                <td className="py-1.5 pr-3">
                  <Link to={`/admin/associados/${f.member.id}?tab=armas`} className="text-cbt-orange hover:underline">
                    {f.member.fullName}
                  </Link>
                </td>
                <td className="py-1.5 pr-3">
                  {[f.brand, f.model].filter(Boolean).join(' ') || FIREARM_CATEGORIES[f.category].label}
                  <span className="text-muted-foreground">
                    {' · '}
                    {FIREARM_CATEGORIES[f.category].label}
                    {f.caliber ? ` · ${f.caliber}` : ''}
                  </span>
                </td>
                <td className="py-1.5 pr-3">
                  <select
                    value={chosen[f.id] ?? ''}
                    onChange={(e) => {
                      const v = e.target.value as '' | PfLegalGroup;
                      setChosen((p) => ({ ...p, [f.id]: v }));
                      if (!v) setChecked((p) => ({ ...p, [f.id]: false }));
                    }}
                    className="w-full max-w-[22rem] rounded-md bg-muted border border-border text-foreground px-2 py-1 text-xs"
                  >
                    <option value="">— escolher —</option>
                    {PF_LEGAL_GROUPS.map((g) => (
                      <option key={g} value={g}>
                        {PF_LEGAL_GROUP_LABELS[g]}
                        {g === f.suggestedLegalGroup ? ' (sugerido)' : ''}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs font-tactical text-muted-foreground">
        {items.length} arma(s) sem grupo legal. A sugestão vem do tipo e do calibre; confira no CRAF antes de marcar
        (ex.: carabina .22 pode ser de repetição — ALRP — ou semiautomática — ALRSP).
      </p>
    </div>
  );
};

export default PfLegalGroupReview;

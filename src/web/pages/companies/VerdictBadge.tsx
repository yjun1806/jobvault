import type { Company } from '../../lib/types.ts'
import { Badge } from '../../components/ui.tsx'
import { verdictText, verdictTone, type VerdictKind } from '../../lib/labels.ts'

export function VerdictBadge({ kind, v }: { kind: VerdictKind; v: Company['verdicts']['growth']['value'] }) {
  return v === 'unknown' ? <span className="app-muted">—</span> : <Badge tone={verdictTone[v]}>{verdictText(kind, v)}</Badge>
}

// 나, 찾는 조건 입력. 처음 설정과 찾는 조건 화면이 함께 쓴다
import { useRef, useState } from 'react'
import type { Me, Preferences } from '../lib/types.ts'
import { api } from '../lib/api.ts'
import { changedFields } from '../lib/settings.ts'
import { useSave, SaveStatus, TextInput, NumberInput, NumberField, ListInput, Segmented, Check2, TextArea, Field } from './forms.tsx'

type MeBody = Omit<Me, 'schemaVersion' | 'createdAt' | 'updatedAt' | 'updatedBy'>
type PrefBody = Omit<Preferences, 'schemaVersion' | 'createdAt' | 'updatedAt' | 'updatedBy'>

export const emptyMe: MeBody = { name: '', stage: 'new', years: 0, headline: '', skills: [] }
export const emptyPrefs: PrefBody = {
  roles: [], experienceRange: { min: 0, max: 5, includeAny: true }, skills: [], locations: [], remote: 'any',
  employmentTypes: ['full-time'], salaryMin: null, avoid: [], commute: { from: '', fromCoords: null, maxMinutes: 70, mode: 'transit' },
}

// 찾는 조건을 처음 적을 때, 앞 단계(나에 대해)에 적은 것으로 기본값을 채운다
export function prefsFromMe(me: Me | null | undefined): PrefBody {
  if (!me) return emptyPrefs
  const range = me.stage === 'new'
    ? { min: 0, max: 1, includeAny: true }
    : { min: Math.max(0, me.years - 2), max: me.years + 3, includeAny: true }
  return {
    ...emptyPrefs,
    skills: me.skills,
    experienceRange: range,
    employmentTypes: me.stage === 'new' ? ['full-time', 'intern'] : ['full-time'],
  }
}

const strip = <T extends object>(v: T) => {
  const { schemaVersion: _a, createdAt: _b, updatedAt: _c, updatedBy: _d, ...rest } = v as T & Record<string, unknown>
  return rest
}

// 이미 있는 설정은 바꾼 칸만 보내고, 처음 적는 것은 통째로 만든다
// base는 이 창을 연 때(또는 마지막으로 저장한 때)의 값이다. 열려 있는 동안 다른 곳에서 바뀐 칸은 건드리지 않는다
async function saveSingle<T extends Record<string, unknown>>(name: string, base: { current: T | undefined }, after: T) {
  if (!base.current) await api.putSingle(name, after)
  else {
    const patch = changedFields(base.current, after)
    if (Object.keys(patch).length > 0) await api.patchSingle(name, patch)
  }
  base.current = after
}

export function MeForm({ me, onSaved, onBack, backLabel = '이전', submitLabel = '저장' }: { me?: Me; onSaved?: () => void; onBack?: () => void; backLabel?: string; submitLabel?: string }) {
  const base = useRef<MeBody | undefined>(me ? (strip(me) as MeBody) : undefined)
  const [v, setV] = useState<MeBody>(base.current ?? emptyMe)
  const save = useSave()
  return (
    <form className="app-form" onSubmit={(e) => { e.preventDefault(); void save.run(() => saveSingle('me', base, v)).then((ok) => ok && onSaved?.()) }}>
      <TextInput label="이름" value={v.name} onChange={(name) => setV({ ...v, name })} help="화면에만 보입니다. 밖으로 보내지 않습니다." />
      <Field label="지금 나는">
        {() => <Segmented label="지금 나는" value={v.stage} onChange={(stage) => setV({ ...v, stage, years: stage === 'new' ? 0 : v.years })} options={[['new', '신입'], ['experienced', '경력'], ['returning', '다시 시작']]} />}
      </Field>
      <NumberInput label="경력" unit="년" value={v.years} onChange={(n) => setV({ ...v, years: n ?? 0 })} />
      <TextInput label="한 줄 소개" optional value={v.headline} onChange={(headline) => setV({ ...v, headline })} placeholder="예: 프론트엔드 개발 2년 차" />
      <ListInput label="기술" wide value={v.skills} onChange={(skills) => setV({ ...v, skills })} />
      <div className="app-form__wide app-toolbar">
        {onBack ? <button type="button" className="ui-btn ui-btn--secondary" onClick={onBack}>{backLabel}</button> : null}
        <button type="submit" className="ui-btn ui-btn--primary" disabled={!v.name.trim()}>{submitLabel}</button>
        <SaveStatus state={save.state} />
      </div>
    </form>
  )
}

export function PreferencesForm({ prefs, me, onSaved, onBack, backLabel = '이전', submitLabel = '저장' }: { prefs?: Preferences; me?: Me | null; onSaved?: () => void; onBack?: () => void; backLabel?: string; submitLabel?: string }) {
  const base = useRef<PrefBody | undefined>(prefs ? (strip(prefs) as PrefBody) : undefined)
  const [v, setV] = useState<PrefBody>(base.current ?? prefsFromMe(me))
  const save = useSave()
  const types: [PrefBody['employmentTypes'][number], string][] = [['full-time', '정규직'], ['contract', '계약직'], ['intern', '인턴'], ['part-time', '파트타임'], ['freelance', '프리랜서']]
  return (
    <form className="app-form" onSubmit={(e) => { e.preventDefault(); void save.run(() => saveSingle('preferences', base, v)).then((ok) => ok && onSaved?.()) }}>
      <ListInput label="직무" wide value={v.roles} onChange={(roles) => setV({ ...v, roles })} help="쉼표로 나눠 적습니다. 예: 프론트엔드 개발, 웹 개발" />
      <Field label="지원할 공고의 경력 조건" wide help="「경력 3년 이상」처럼 하한만 적힌 공고는 하한이 이 범위 안이면 넣습니다.">
        {() => (
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
            <NumberField label="최소 경력" style={{ width: 96 }} value={v.experienceRange.min} onChange={(n) => setV({ ...v, experienceRange: { ...v.experienceRange, min: n ?? 0 } })} />
            <span className="app-muted">년부터</span>
            <NumberField label="최대 경력" style={{ width: 96 }} value={v.experienceRange.max} onChange={(n) => setV({ ...v, experienceRange: { ...v.experienceRange, max: n ?? 0 } })} />
            <span className="app-muted">년까지</span>
            <Check2 label="경력 무관 공고도 넣기" checked={v.experienceRange.includeAny} onChange={(includeAny) => setV({ ...v, experienceRange: { ...v.experienceRange, includeAny } })} />
          </div>
        )}
      </Field>
      <ListInput label="기술" wide value={v.skills} onChange={(skills) => setV({ ...v, skills })} />
      <ListInput label="근무 지역" value={v.locations} onChange={(locations) => setV({ ...v, locations })} help="예: 서울, 경기 성남" />
      <Field label="원격 근무">
        {() => <Segmented label="원격 근무" value={v.remote} onChange={(remote) => setV({ ...v, remote })} options={[['any', '상관없음'], ['prefer', '있으면 좋음'], ['only', '원격만']]} />}
      </Field>
      <Field label="고용 형태" wide>
        {() => (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20 }}>
            {types.map(([t, l]) => (
              <Check2 key={t} label={l} checked={v.employmentTypes.includes(t)}
                onChange={(on) => setV({ ...v, employmentTypes: on ? [...v.employmentTypes, t] : v.employmentTypes.filter((x) => x !== t) })} />
            ))}
          </div>
        )}
      </Field>
      <TextInput label="출퇴근 출발지" value={v.commute.from} onChange={(from) => setV({ ...v, commute: { ...v.commute, from, fromCoords: from === base.current?.commute.from ? base.current.commute.fromCoords : null } })} help="역 이름이면 충분합니다. 출퇴근 시간을 잴 때만 씁니다." placeholder="예: 합정역" />
      <NumberInput label="출퇴근 한도" unit="분" value={v.commute.maxMinutes} min={5} max={300} onChange={(n) => setV({ ...v, commute: { ...v.commute, maxMinutes: n ?? 70 } })} help="넘는 회사는 적합도에서 깎습니다." />
      <Field label="이동 수단">
        {() => <Segmented label="이동 수단" value={v.commute.mode} onChange={(mode) => setV({ ...v, commute: { ...v.commute, mode } })} options={[['transit', '대중교통'], ['car', '자동차']]} />}
      </Field>
      <NumberInput label="연봉 하한" unit="만 원" value={v.salaryMin} onChange={(salaryMin) => setV({ ...v, salaryMin })} help="비워 두면 보지 않습니다." />
      <TextArea label="피하고 싶은 것" optional value={v.avoid.join('\n')} onChange={(t) => setV({ ...v, avoid: t.split('\n').map((x) => x.trim()).filter(Boolean) })} placeholder="한 줄에 하나씩. 예: 파견 근무" />
      <div className="app-form__wide app-toolbar">
        {onBack ? <button type="button" className="ui-btn ui-btn--secondary" onClick={onBack}>{backLabel}</button> : null}
        <button type="submit" className="ui-btn ui-btn--primary" disabled={v.roles.length === 0 || !v.commute.from.trim() || v.employmentTypes.length === 0}>{submitLabel}</button>
        <SaveStatus state={save.state} />
      </div>
    </form>
  )
}

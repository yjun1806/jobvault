// 처음 설정: 나에 대해 → 이력 → 찾는 조건 → 조사할 곳
import { useState } from 'react'
import { LockSimple } from '@phosphor-icons/react'
import type { VaultState } from '../lib/types.ts'
import { MeForm, PreferencesForm } from '../components/profileForms.tsx'
import { SkillGrid, Watchlist, useSkills } from './Sources.tsx'
import { ResumeUploadBox } from './ProfileParts.tsx'

const STEPS = [
  ['나에 대해', '이름과 지금 상황'],
  ['이력', '이력서 올리기'],
  ['찾는 공고', '직무, 경력, 지역'],
  ['조사할 곳', '사이트 고르기'],
] as const

export function Onboarding({ state, onDone }: { state: VaultState; onDone: () => void }) {
  const start = state.singles.me ? (state.singles.preferences ? 3 : 2) : 0
  const [step, setStep] = useState(start)
  const skills = useSkills()
  const next = () => setStep((s) => Math.min(s + 1, STEPS.length - 1))

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-subtle)', padding: '40px 24px 64px', boxSizing: 'border-box' }}>
      <div style={{ maxWidth: 760, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 28 }}>
        <div className="app-brand" style={{ padding: 0 }}>
          <span className="app-brand__mark"><LockSimple size={16} weight="bold" aria-hidden /></span>
          <div><div className="app-brand__name">jobvault</div><div className="app-brand__where">처음 설정</div></div>
        </div>

        <ol className="ui-stepper" aria-label="설정 단계">
          {STEPS.map(([title, desc], i) => (
            <li className="ui-stepper__step" key={title} data-state={i < step ? 'done' : undefined} aria-current={i === step ? 'step' : undefined}>
              <span className="ui-stepper__marker">
                <span className="ui-stepper__num" aria-hidden>{i + 1}</span>
                <svg className="ui-stepper__check" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M20 6 9 17l-5-5" pathLength={1} /></svg>
              </span>
              <span className="ui-stepper__body"><span className="ui-stepper__title">{title}</span><span className="ui-stepper__desc">{desc}</span></span>
            </li>
          ))}
        </ol>

        <section style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius-xl)', padding: 32, display: 'flex', flexDirection: 'column', gap: 24 }}>
          {step === 0 ? (
            <>
              <Head title="반갑습니다. 먼저 나에 대해 알려 주세요" text="신입이든 경력이든 다시 시작하든 괜찮습니다. 모두 이 컴퓨터의 data 폴더에만 저장됩니다." />
              <MeForm me={state.singles.me} onSaved={next} submitLabel="저장하고 다음" />
            </>
          ) : null}
          {step === 1 ? (
            <>
              <Head title="이력서가 있으면 올려 주세요" text="에이전트가 이력서를 읽어 경력과 프로젝트로 나누고, 공고마다 적합도를 매길 때 씁니다. 나중에 올려도 됩니다." />
              <ResumeUploadBox />
              <div className="app-toolbar">
                <button type="button" className="ui-btn ui-btn--secondary" onClick={() => setStep(0)}>이전</button>
                <span style={{ flex: 1 }} />
                <button type="button" className="ui-btn ui-btn--primary" onClick={next}>다음</button>
              </div>
            </>
          ) : null}
          {step === 2 ? (
            <>
              <Head title="어떤 공고를 찾을까요?" text="에이전트는 이 조건으로 공고를 찾고 적합도를 매깁니다. 나중에 내 프로필에서 바꿀 수 있습니다." />
              <PreferencesForm prefs={state.singles.preferences} onSaved={next} submitLabel="저장하고 조사할 곳 고르기" />
            </>
          ) : null}
          {step === 3 ? (
            <>
              <Head title="어디서 찾을까요?" text="켜 둔 사이트에서만 공고를 찾습니다. 가고 싶은 회사가 있으면 아래에 적어 두세요." />
              <SkillGrid skills={(skills ?? []).filter((s) => s.kind === 'source')} state={state} loading={skills === null} empty="아직 공고 조사 스킬이 없습니다. git pull로 받으면 나타납니다." />
              <h3 className="ui-heading ui-heading--3" style={{ margin: 0 }}>지켜볼 회사</h3>
              <Watchlist state={state} />
              <div className="app-toolbar">
                <button type="button" className="ui-btn ui-btn--secondary" onClick={() => setStep(2)}>이전</button>
                <span style={{ flex: 1 }} />
                <button type="button" className="ui-btn ui-btn--primary" disabled={!state.singles.me || !state.singles.preferences} onClick={onDone}>시작하기</button>
              </div>
            </>
          ) : null}
        </section>
        <p className="app-saved" style={{ justifyContent: 'center' }}><LockSimple size={14} aria-hidden />입력한 내용은 data 폴더에만 저장되고 밖으로 나가지 않습니다</p>
      </div>
    </div>
  )
}

function Head({ title, text }: { title: string; text: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <h1 className="ui-heading ui-heading--1" style={{ margin: 0 }}>{title}</h1>
      <p style={{ margin: 0, color: 'var(--text-2)' }}>{text}</p>
    </div>
  )
}

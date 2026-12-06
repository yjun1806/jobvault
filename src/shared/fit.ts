// 적합도 점수를 나누는 기준. 화면의 배지, 낮은 적합도 묶음, 서류 통과율 표가 모두 이 값을 쓴다
export const FIT_HIGH = 80
export const FIT_LOW = 55

export type FitLevel = 'high' | 'mid' | 'low'

export function fitLevel(score: number): FitLevel {
  return score >= FIT_HIGH ? 'high' : score >= FIT_LOW ? 'mid' : 'low'
}

// FIT_LOW 아래면 낮은 적합도다
export const isLowScore = (score: number): boolean => score < FIT_LOW

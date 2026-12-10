import { describe, expect, it } from 'vitest'
import { parseTasks, selfScore } from './tasks'

describe('exercices MCS', () => {
  it('normalise les alias et calcule le total', () => {
    const [t] = parseTasks({
      tasks: [
        {
          id: 'x',
          title: 'Pricing',
          time_minutes: 30,
          scenario: 'ctx',
          requirements: ['a', 'b'],
          rubric: [{ criterion: 'NPV (2)', marks: 3 }, 'Ethics', { text: '' }],
          model_answer: 'm',
        },
      ],
    })
    expect(t.minutes).toBe(30)
    expect(t.task).toBe('- a\n- b')
    expect(t.marking).toEqual([{ text: 'NPV', marks: 3 }, { text: 'Ethics', marks: 1 }])
    expect(t.totalMarks).toBe(4)
    expect(selfScore(t, [0])).toBe(3)
  })
  it('ignore les entrées invalides et les doublons', () => {
    expect(parseTasks([null, { title: 'A', id: 'a' }, { title: 'B', id: 'a' }]).map((t) => t.id)).toEqual(['a'])
    expect(parseTasks('oops')).toEqual([])
  })
})

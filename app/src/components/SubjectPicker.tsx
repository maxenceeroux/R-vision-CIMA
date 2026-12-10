import { SUBJECT_IDS, SUBJECTS, type SubjectId } from '../lib/subjects'

/**
 * Sélecteur de matière (P2, E2, F2, MCS), contrôlé.
 * Usage typique : const [subject, setSubject] = useSubject(); <SubjectPicker value={subject} onChange={setSubject} />
 * `subjects` restreint la liste (ex. OT_SUBJECTS pour l'examen blanc).
 */
export function SubjectPicker({
  value,
  onChange,
  subjects = SUBJECT_IDS,
}: {
  value: SubjectId
  onChange: (id: SubjectId) => void
  subjects?: SubjectId[]
}) {
  return (
    <div role="radiogroup" aria-label="Matière" className="flex gap-2 overflow-x-auto pb-1">
      {subjects.map((id) => {
        const s = SUBJECTS[id]
        const active = id === value
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={active}
            title={s.name}
            onClick={() => onChange(id)}
            className={`flex min-h-10 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition ${
              active ? 'border-transparent text-white shadow-card' : 'border-line bg-surface text-fg hover:bg-surface-2'
            }`}
            style={active ? { backgroundColor: s.color } : undefined}
          >
            {!active && <span aria-hidden className="size-2.5 rounded-full" style={{ backgroundColor: s.color }} />}
            {id}
          </button>
        )
      })}
    </div>
  )
}

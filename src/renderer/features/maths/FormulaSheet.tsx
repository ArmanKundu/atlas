import {
  FORMULA_COURSE_LABELS,
  FORMULA_COURSES,
  FORMULA_SHEETS,
  type FormulaCourse,
} from '@shared/formula-sheet'
import { Markdown } from '@/design/Markdown'
import { Segmented } from '@/design/Segmented'
import { useSetting } from '@/lib/settings'

/** The Maths formula sheet for Methods or General, each result set as display maths. */
export function FormulaSheet() {
  const [course, setCourse] = useSetting<FormulaCourse>('formulas.course', 'methods')
  return (
    <div>
      <Segmented
        label="Course"
        value={course}
        onChange={setCourse}
        className="mb-6"
        options={FORMULA_COURSES.map((c) => ({ value: c, label: FORMULA_COURSE_LABELS[c] }))}
      />
      <div className="flex flex-col gap-8">
        {FORMULA_SHEETS[course].map((section) => (
          <section key={section.title}>
            <h2 className="mb-3 font-semibold text-ink">{section.title}</h2>
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {section.items.map((item) => (
                <li
                  key={item.name}
                  className="flex flex-col rounded-lg border border-line bg-surface px-4 pt-3 pb-1"
                >
                  <p className="text-2xs text-ink-3">{item.name}</p>
                  <div className="overflow-x-auto [&_.katex-display]:my-2">
                    <Markdown>{`$$${item.tex}$$`}</Markdown>
                  </div>
                  {item.note ? <p className="pb-2 text-2xs text-ink-3">{item.note}</p> : null}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <p className="mt-8 text-2xs text-ink-3">
        Standard results for revision. In the exam, use the formula sheet VCAA provides.
      </p>
    </div>
  )
}

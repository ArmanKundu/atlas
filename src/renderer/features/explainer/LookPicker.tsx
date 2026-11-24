import type { ReactNode } from 'react'
import { Popover } from 'radix-ui'
import { Check, ChevronDown } from 'lucide-react'
import { LESSON_LOOKS, type LessonLook } from '@shared/lesson-looks'
import { cn } from '@/lib/cn'

/** A tiny drawing of each look, so the choice can be seen rather than read. */
function Thumb({ look }: { look: LessonLook }): ReactNode {
  const frame = 'block h-full w-full'
  switch (look) {
    case 'whiteboard':
      return (
        <svg viewBox="0 0 96 60" className={frame} aria-hidden>
          <rect width="96" height="60" fill="#fbfaf6" />
          <path d="M10 16 q6 -6 12 0 t12 0" stroke="#1a5fd0" strokeWidth="2.2" fill="none" />
          <path d="M10 28 h26 M10 36 h18" stroke="#212121" strokeWidth="2" strokeLinecap="round" />
          <path d="M52 44 L60 18 L80 44 Z" stroke="#d6336c" strokeWidth="2" fill="none" />
          <path d="M70 52 l10 -4" stroke="#212121" strokeWidth="3" strokeLinecap="round" />
        </svg>
      )
    case 'graphs':
      return (
        <svg viewBox="0 0 96 60" className={frame} aria-hidden>
          <rect width="96" height="60" fill="#14171c" />
          <path d="M12 48 H88 M20 54 V8" stroke="#cfd6df" strokeWidth="1.4" />
          <path
            d="M20 44 C36 44 40 12 56 14 S76 40 88 22"
            stroke="#4dabf7"
            strokeWidth="2.4"
            fill="none"
          />
          <circle cx="56" cy="14" r="3" fill="#f06595" />
          <path d="M36 48 V30" stroke="#ffa94d" strokeWidth="1.4" strokeDasharray="3 3" />
        </svg>
      )
    case '3d':
      return (
        <svg viewBox="0 0 96 60" className={frame} aria-hidden>
          <defs>
            <radialGradient id="look-ball" cx="35%" cy="35%" r="70%">
              <stop offset="0" stopColor="#9ec5ff" />
              <stop offset="1" stopColor="#1c5fd4" />
            </radialGradient>
          </defs>
          <rect width="96" height="60" fill="#0e1a2e" />
          <ellipse cx="48" cy="50" rx="30" ry="5" fill="#000" opacity="0.35" />
          <circle cx="48" cy="28" r="14" fill="url(#look-ball)" />
          <circle cx="26" cy="20" r="7" fill="#f8f9fa" />
          <circle cx="70" cy="20" r="7" fill="#f8f9fa" />
          <path d="M33 22 L37 25 M63 22 L59 25" stroke="#cfd6df" strokeWidth="2" />
        </svg>
      )
    case 'cartoon':
      return (
        <svg viewBox="0 0 96 60" className={frame} aria-hidden>
          <rect width="96" height="60" fill="#fff4e0" />
          <circle cx="78" cy="12" r="7" fill="#ffd43b" />
          <path d="M0 50 Q30 36 60 48 T96 44 V60 H0 Z" fill="#8ce99a" />
          <rect
            x="22"
            y="30"
            width="26"
            height="12"
            rx="4"
            fill="#ff6b6b"
            stroke="#212121"
            strokeWidth="1.6"
          />
          <circle cx="28" cy="44" r="4" fill="#212121" />
          <circle cx="42" cy="44" r="4" fill="#212121" />
          <circle cx="62" cy="30" r="5" fill="#fff" stroke="#212121" strokeWidth="1.6" />
          <circle cx="63" cy="30" r="1.6" fill="#212121" />
        </svg>
      )
    case 'walkthrough':
      return (
        <svg viewBox="0 0 96 60" className={frame} aria-hidden>
          <rect width="96" height="60" fill="#ffffff" />
          <rect x="8" y="8" width="80" height="14" rx="3" fill="#f1f3f5" />
          <path d="M12 15 h40" stroke="#212121" strokeWidth="2" />
          <text x="10" y="34" fontSize="8" fontWeight="700" fill="#212121">
            a.
          </text>
          <path d="M22 31 h38 M22 39 h30" stroke="#868e96" strokeWidth="1.6" />
          <rect
            x="62"
            y="27"
            width="26"
            height="14"
            rx="3"
            fill="none"
            stroke="#b93d3f"
            strokeWidth="1.6"
          />
          <text x="66" y="37" fontSize="7" fill="#b93d3f">
            1M 1A
          </text>
          <text x="10" y="52" fontSize="8" fontWeight="700" fill="#212121">
            b.
          </text>
          <path d="M22 49 h44" stroke="#868e96" strokeWidth="1.6" />
        </svg>
      )
    default:
      return (
        <svg viewBox="0 0 96 60" className={frame} aria-hidden>
          <rect width="96" height="60" fill="#f1f3f5" />
          <rect x="8" y="10" width="36" height="22" rx="3" fill="#fbfaf6" stroke="#ced4da" />
          <rect x="52" y="10" width="36" height="22" rx="3" fill="#14171c" />
          <rect x="8" y="36" width="36" height="16" rx="3" fill="#fff4e0" stroke="#ced4da" />
          <rect x="52" y="36" width="36" height="16" rx="3" fill="#0e1a2e" />
          <path
            d="M60 26 C66 26 68 14 74 15 S82 24 84 18"
            stroke="#4dabf7"
            strokeWidth="1.6"
            fill="none"
          />
        </svg>
      )
  }
}

/** The Explainer's look: a dropdown of thumbnails. */
export function LookPicker({
  value,
  onChange,
  models3d,
}: {
  value: LessonLook
  onChange: (look: LessonLook) => void
  /** 3D can be switched off by the admin. */
  models3d: boolean
}) {
  const looks = LESSON_LOOKS.filter((l) => models3d || l.id !== '3d')
  const current = LESSON_LOOKS.find((l) => l.id === value) ?? LESSON_LOOKS[0]
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={`Lesson look: ${current.name}`}
          className="flex h-8 items-center gap-2 rounded-full py-1 pr-2.5 pl-1 text-2xs text-ink-2 ring-1 ring-line select-none hover:bg-hover hover:text-ink data-[state=open]:bg-hover"
        >
          <span className="block h-6 w-10 overflow-hidden rounded-full ring-1 ring-line">
            <Thumb look={current.id} />
          </span>
          {current.name}
          <ChevronDown className="size-3.5" aria-hidden />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          className="animate-fade z-50 w-[560px] rounded-xl bg-surface p-2 shadow-dialog ring-1 ring-line"
        >
          <p className="px-1.5 pt-1 pb-2 text-2xs font-medium text-ink-3">How should it look?</p>
          <div role="radiogroup" aria-label="Lesson look" className="grid grid-cols-3 gap-1.5">
            {looks.map((look) => (
              <Popover.Close asChild key={look.id}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={look.id === value}
                  onClick={() => onChange(look.id)}
                  className={cn(
                    'flex flex-col gap-1.5 rounded-lg p-1.5 text-left ring-1 ring-transparent hover:bg-hover',
                    look.id === value && 'bg-blue-soft ring-blue-line hover:bg-blue-soft',
                  )}
                >
                  <span className="relative block aspect-[8/5] w-full overflow-hidden rounded-md ring-1 ring-line">
                    <Thumb look={look.id} />
                    {look.id === value ? (
                      <span className="absolute top-1 right-1 grid size-5 place-items-center rounded-full bg-blue text-white">
                        <Check className="size-3" aria-hidden />
                      </span>
                    ) : null}
                  </span>
                  <span className="px-0.5">
                    <span className="block font-medium text-ink">{look.name}</span>
                    <span className="block text-2xs leading-4 text-ink-3">{look.blurb}</span>
                  </span>
                </button>
              </Popover.Close>
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

import {
  Banknote,
  Bell,
  Camera,
  Car,
  Cloud,
  CloudRain,
  Clock,
  Coffee,
  Crown,
  Diamond,
  Eye,
  Flame,
  Flower2,
  Ghost,
  Heart,
  Hourglass,
  House,
  KeyRound,
  Lock,
  Moon,
  Music,
  PersonStanding,
  Phone,
  Plane,
  Route,
  Skull,
  Smile,
  Snowflake,
  Star,
  Sun,
  TreePine,
  Waves,
  Wind,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import { emojiFor, iconFor, type IconKey } from '@shared/lyrics'

const ICONS: Record<IconKey, LucideIcon> = {
  hourglass: Hourglass,
  clock: Clock,
  flame: Flame,
  moon: Moon,
  sun: Sun,
  star: Star,
  rain: CloudRain,
  waves: Waves,
  heart: Heart,
  wind: Wind,
  cloud: Cloud,
  snow: Snowflake,
  music: Music,
  eye: Eye,
  home: House,
  car: Car,
  phone: Phone,
  money: Banknote,
  crown: Crown,
  bolt: Zap,
  flower: Flower2,
  tree: TreePine,
  key: KeyRound,
  plane: Plane,
  smile: Smile,
  skull: Skull,
  lock: Lock,
  bell: Bell,
  camera: Camera,
  dance: PersonStanding,
  road: Route,
  diamond: Diamond,
  ghost: Ghost,
  coffee: Coffee,
}

/** A word's picture, drawn in the highlight colour at `1em` of the surrounding text. */
export function WordIcon({ name }: { name: IconKey }) {
  const Icon = ICONS[name]
  return <Icon aria-hidden strokeWidth={2.4} style={{ width: '0.62em', height: '0.62em' }} />
}

/** The picture for a word in the chosen mode: a line icon, an emoji, or nothing. */
export function Glyph({ word, mode }: { word: string; mode: 'icons' | 'emoji' | 'off' }) {
  if (mode === 'off') return null
  if (mode === 'emoji') {
    const emoji = emojiFor(word)
    return emoji ? <span className="mx-emoji">{emoji}</span> : null
  }
  const icon = iconFor(word)
  return icon ? <WordIcon name={icon} /> : null
}

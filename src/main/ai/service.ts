import { spawn } from 'node:child_process'
import { readUnits, unitContext } from '@shared/units'
import { AtlasError } from '@shared/errors'
import {
  AiConfigSchema,
  PROVIDER_IDS,
  type AiConfig,
  type ChatAttachment,
  type ChatMessage,
  type ChatSource,
  type ProviderId,
  type ProviderStatus,
} from '@shared/models'
import type { Database, Row } from '../db/database'
import type { Logger } from '../log'
import type { ProfileManager } from '../profiles'
import { AiError, shouldFallThrough } from './errors'
import { actionRules } from '@shared/actions'
import { citedSources, onTopic, wantsLibrary } from '@shared/retrieval'
import { teamDirectory } from '@shared/characters'
import { agentSystemPrompt } from './prompts/agents'
import {
  lessonFollowUpPrompt,
  lessonSystemPrompt,
  mightWant3d,
  type LessonOptions,
} from './prompts/lesson'
import type { AiDetails } from '@shared/community'
import { parseLesson, parseLessonPartial } from '@shared/lesson'
import {
  applyScenePatch,
  auditLesson,
  followUpContext,
  issueScenes,
  scenesText,
  tidyLessonText,
} from '@shared/lesson-audit'
import { DETAILS_PROMPT, DIGEST_PROMPT, TASK_PROMPTS, type CompleteTask } from './prompts/tasks'
import { extname } from 'node:path'
import { extractText } from '../extract-text'
import {
  canSeeFiles,
  isImageFile,
  listModels,
  providerDef,
  providerStatus,
  resolveModel,
  streamFrom,
  type AdapterContext,
  type ChatTurn,
  type TokenUsage,
} from './providers'
import type { SecretStore } from './secrets'
import { localModels } from './local-model'

const STOPWORDS = new Set(
  'about after again also because been before being between both could does doing during each from further have having here into more most other over same should some such than that their them then there these they this those through under until very were what when where which while will with would your explain question answer please'.split(
    ' ',
  ),
)

/** An OR query of the distinctive words in a question, for retrieving relevant pages. */
export function toRetrievalQuery(input: string): string {
  const words = [
    ...new Set(
      input
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter((w) => w.length >= 4 && !STOPWORDS.has(w)),
    ),
  ]
  return words
    .slice(0, 10)
    .map((w) => `"${w}"`)
    .join(' OR ')
}

/** Questions about what the course covers: "is X in the study design?", "do I need to know Y?". */
export function isStudyDesignQuestion(input: string): boolean {
  return /study design|syllabus|curriculum|examinable|assessable|on the course|in the course|dot ?point|key knowledge|key skills|(do|will) (i|we) need to (know|learn)|(is|are) .{1,60} (in|on|part of) (the )?(course|exam|methods|specialist|chemistry|biology|accounting|general)/i.test(
    input,
  )
}

/** Tells the tutor how to answer a study-design question from the imported study design. */
export function studyDesignRule(found: number[]): string {
  return found.length
    ? `This is a question about what the course covers. Answer from the study design pages cited as ${found.map((n) => `[${n}]`).join(', ')}: say yes or no first, then quote the exact dot point (key knowledge or key skill) word for word in a quote block, and name its unit and area of study. If the pages do not cover it, say it does not appear in the imported study design rather than guessing.`
    : "This is a question about what the course covers, but the student has not imported this subject's study design. Say so, suggest importing it in the Library (it is detected as a Study design), and give your best answer clearly marked as unchecked against the official document."
}

/** The part of a page around the first matching word, capped at `size` characters. */
export function excerptAround(text: string, query: string, size = 1500): string {
  const words = query
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 4)
  const lower = text.toLowerCase()
  let at = -1
  for (const word of words) {
    const index = lower.indexOf(word)
    if (index !== -1 && (at === -1 || index < at)) at = index
  }
  const start = Math.max(0, (at === -1 ? 0 : at) - Math.floor(size / 3))
  const slice = text
    .slice(start, start + size)
    .replace(/\s+/g, ' ')
    .trim()
  return `${start > 0 ? '… ' : ''}${slice}${start + size < text.length ? ' …' : ''}`
}

function toChatMessage(row: Row): ChatMessage {
  return {
    id: String(row['id']),
    chatId: String(row['chatId']),
    createdAt: Number(row['createdAt']),
    role: row['role'] === 'assistant' ? 'assistant' : 'user',
    contentMd: String(row['contentMd'] ?? ''),
    provider: (row['provider'] as string | null) ?? null,
    model: (row['model'] as string | null) ?? null,
    sources: Array.isArray(row['sources']) ? (row['sources'] as ChatSource[]) : [],
    attachments: Array.isArray(row['attachments']) ? (row['attachments'] as ChatAttachment[]) : [],
    status:
      (['streaming', 'done', 'error', 'cancelled'] as const).find((s) => s === row['status']) ??
      'done',
    error: (row['error'] as string | null) ?? null,
  }
}

export interface AiServiceDeps {
  /** Something the AI changed in the background (a tidier title). */
  onChanged?: (what: 'chats' | 'library', id: string) => void
  profiles: ProfileManager
  secrets: SecretStore
  log: Logger
  emitDelta: (payload: { chatId: string; messageId: string; text: string }) => void
  emitFinished: (payload: { chatId: string; message: ChatMessage }) => void
  emitLesson?: (
    event:
      | { kind: 'delta'; requestId: string; text: string }
      | {
          kind: 'done'
          requestId: string
          text: string
          provider: string | null
          error: string | null
          tokens?: number | null
        },
  ) => void
}

/**
 * Everything AI: which providers are connected, which one handles a request, grounded chat with
 * streaming, and one-shot jobs. Runs only in the main process; keys never leave it.
 */
/**
 * Chat is a conversation: a quick first word matters more than the deepest model. When the
 * student hasn't picked a model, chat through Claude Code uses Sonnet, which starts answering
 * about a second sooner than the CLI's default. Marking, explainers and notes keep the default.
 */
function fastDefault(provider: ProviderId, task: string): string | null {
  // Sorting a quick note is a small job that should feel instant: the smallest, fastest model.
  if (
    (task === 'capture_sort' || task === 'capture_clean') &&
    (provider === 'claude-code' || provider === 'anthropic-api')
  )
    return 'claude-haiku-5-5'
  // Exams are written in parallel pieces: the faster model keeps a paper to a couple of minutes.
  // A model the student picked in Settings still wins.
  return provider === 'claude-code' &&
    (task === 'chat' || task === 'exam' || task === 'exam_outline')
    ? 'claude-sonnet-5-5'
    : null
}

/**
 * The screen helper's "Quick" answers: a faster model where the provider offers one, even if the
 * student picked a deeper model for everything else. "In depth" keeps their choice.
 */
function quickModel(provider: ProviderId): string | null {
  return provider === 'claude-code' || provider === 'anthropic-api' ? 'claude-sonnet-5-5' : null
}

export class AiService {
  private readonly running = new Map<string, AbortController>()
  /** Text streamed so far for each reply in progress, by message id. */
  private readonly partial = new Map<string, string>()

  /** Extra context from the shared library (spaces, matching items, how to share). */
  private sharedContext: ((question: string) => Promise<string | null>) | null = null

  constructor(private readonly deps: AiServiceDeps) {}

  private schoolContext: (() => string) | null = null

  /** The student's synced school day (Compass lessons, tasks, results) for the system prompt. */
  setSchoolContext(fn: () => string): void {
    this.schoolContext = fn
  }

  setSharedContext(fn: (question: string) => Promise<string | null>): void {
    this.sharedContext = fn
  }

  /** The shared-library context, or nothing if it is slow, offline or signed out. */
  private async shared(question: string): Promise<string | null> {
    if (!this.sharedContext) return null
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500))
    try {
      return await Promise.race([this.sharedContext(question), timeout])
    } catch (error) {
      this.deps.log.warn(`shared context failed: ${String(error)}`)
      return null
    }
  }

  private db(): Database {
    return this.deps.profiles.db()
  }

  private secretName(provider: ProviderId): string {
    return `${this.deps.profiles.current?.id ?? 'none'}:${provider}`
  }

  private ctx(provider: ProviderId): AdapterContext {
    return { key: this.deps.secrets.get(this.secretName(provider)) }
  }

  /* ---------- Configuration ---------- */

  config(): AiConfig {
    return AiConfigSchema.parse(this.db().getSetting('ai.config', {}))
  }

  setConfig(patch: Partial<AiConfig>): AiConfig {
    const next = AiConfigSchema.parse({ ...this.config(), ...patch })
    this.db().setSetting('ai.config', next)
    return next
  }

  setKey(provider: ProviderId, key: string): void {
    if (providerDef(provider).kind !== 'api-key')
      throw new AtlasError('bad_request', 'That provider does not use a key.')
    this.deps.secrets.set(this.secretName(provider), key.trim())
    if (!this.config().defaultProvider) this.setConfig({ defaultProvider: provider })
  }

  clearKey(provider: ProviderId): void {
    this.deps.secrets.delete(this.secretName(provider))
    if (this.config().defaultProvider === provider) this.setConfig({ defaultProvider: null })
  }

  async statuses(): Promise<ProviderStatus[]> {
    const models = this.config().models
    return Promise.all(
      PROVIDER_IDS.map((id) => providerStatus(id, this.ctx(id), models[id] ?? null)),
    )
  }

  models(provider: ProviderId): Promise<string[]> {
    return listModels(provider, this.ctx(provider))
  }

  /** Opens the provider's own sign-in in a terminal window. Atlas never sees the credentials. */
  login(provider: ProviderId): void {
    const command = providerDef(provider).loginCommand
    if (!command) throw new AtlasError('bad_request', 'That provider has no sign-in step.')
    if (process.platform === 'darwin') {
      spawn(
        'osascript',
        [
          '-e',
          `tell application "Terminal" to do script "${command}"`,
          '-e',
          'tell application "Terminal" to activate',
        ],
        { detached: true, stdio: 'ignore' },
      ).unref()
    } else if (process.platform === 'win32') {
      spawn('cmd.exe', ['/c', 'start', 'cmd.exe', '/k', command], {
        detached: true,
        stdio: 'ignore',
      }).unref()
    } else {
      spawn('x-terminal-emulator', ['-e', command], { detached: true, stdio: 'ignore' }).unref()
    }
  }

  /* ---------- Routing ---------- */

  /** Providers to try, in order: the task's route, the chat's choice, the default, then the rest. */
  private async order(task: string, preferred?: string | null): Promise<ProviderId[]> {
    const config = this.config()
    const statuses = await this.statuses()
    const ready = new Set(statuses.filter((s) => s.ready).map((s) => s.id))
    const wanted: ProviderId[] = [
      ...(config.routes[task] ?? []),
      ...(PROVIDER_IDS.includes(preferred as ProviderId) ? [preferred as ProviderId] : []),
      ...(config.defaultProvider ? [config.defaultProvider] : []),
    ]
    // With no explicit choice anywhere, use the AI on this computer if it is there; otherwise
    // "No AI" stays off rather than picking an account silently.
    if (wanted.length === 0) return ready.has('atlas-local') ? ['atlas-local'] : []
    return [...new Set([...wanted, ...PROVIDER_IDS])].filter((id) => ready.has(id))
  }

  private bumpUsage(provider: string): void {
    const day = new Date().toISOString().slice(0, 10)
    this.db().tx(() =>
      this.db().run(
        'INSERT INTO ai_usage (day, provider, calls) VALUES (?, ?, 1) ON CONFLICT(day, provider) DO UPDATE SET calls = calls + 1',
        day,
        provider,
      ),
    )
  }

  private async run(input: {
    task: string
    system: string
    messages: ChatTurn[]
    preferred?: string | null
    model?: string | null
    signal: AbortSignal
    onText: (text: string) => void
    maxTokens?: number
    files?: string[]
    /** Put providers that pass this test first (e.g. ones that can see the file). */
    prefer?: (id: ProviderId) => boolean
    /** Answer fast rather than deep (the screen helper's Quick setting). */
    fast?: boolean
  }): Promise<{ text: string; provider: ProviderId; model: string | null; usage?: TokenUsage }> {
    let order = await this.order(input.task, input.preferred)
    const prefer = input.prefer
    if (prefer) order = [...order.filter(prefer), ...order.filter((id) => !prefer(id))]
    if (order.length === 0) throw new AiError('ai_unavailable')
    const models = this.config().models
    let lastError: AiError = new AiError('ai_unavailable')

    for (const provider of order) {
      let emitted = false
      try {
        const ctx = this.ctx(provider)
        // Lessons are long structured JSON: the lighter model writes them well for far less of
        // the student's plan, unless they asked for their chosen model.
        const light =
          input.fast || (input.task === 'explainer' && this.config().lessonWriter === 'light')
        const chosen =
          provider === input.preferred && input.model
            ? input.model
            : ((light ? quickModel(provider) : null) ??
              // Capture sorting is always the smallest model, whatever was picked for chat.
              (input.task === 'capture_sort' || input.task === 'capture_clean'
                ? fastDefault(provider, input.task)
                : null) ??
              models[provider] ??
              fastDefault(provider, input.task))
        const model = await resolveModel(provider, chosen, ctx)
        const result = await streamFrom(
          provider,
          {
            system: input.system,
            messages: input.messages,
            model,
            signal: input.signal,
            maxTokens: input.maxTokens,
            files: input.files,
            onText: (text) => {
              emitted = true
              input.onText(text)
            },
          },
          ctx,
        )
        this.bumpUsage(provider)
        return { text: result.text, provider, model: result.model, usage: result.usage }
      } catch (error) {
        lastError = error instanceof AiError ? error : new AiError('unknown')
        this.deps.log.warn(`ai ${input.task} via ${provider} failed: ${lastError.code}`)
        // Once text has reached the screen, switching provider would garble the answer.
        if (emitted || !shouldFallThrough(lastError.code)) throw lastError
      }
    }
    throw lastError
  }

  /**
   * Small jobs (titles, tidying) run on the AI on this computer: instant, free and private, even
   * when an account is connected. Returns null when it is not installed or gives nothing useful.
   */
  async quick(system: string, prompt: string): Promise<string | null> {
    try {
      if (!(await localModels.installed()).length) return null
      const result = await streamFrom(
        'atlas-local',
        {
          system,
          messages: [{ role: 'user', content: prompt }],
          model: null,
          signal: AbortSignal.timeout(60_000),
          maxTokens: 40,
          onText: () => undefined,
        },
        this.ctx('atlas-local'),
      )
      const line = result.text
        .replace(/<think>[\s\S]*?<\/think>/g, '')
        .split('\n')
        .map((l) => l.replace(/^["'#*\s]+|["'*.\s]+$/g, ''))
        .find(Boolean)
      return line && line.length <= 90 ? line : null
    } catch {
      return null
    }
  }

  /** Gives an imported file a clear title from its first page, unless the student renamed it. */
  async titleSource(sourceId: string, fileTitle: string): Promise<void> {
    const db = this.db()
    const first = db.all(
      'SELECT text FROM pages WHERE source_id = ? ORDER BY number LIMIT 1',
      sourceId,
    )[0]
    const text = String(first?.['text'] ?? '').slice(0, 1500)
    if (text.trim().length < 40) return
    const title = await this.quick(
      'Write a clear title of at most eight words for this study document, like "2023 Chemistry Exam 2" or "Stoichiometry practice questions". Use the year, subject and paper if they appear. Output only the title, with no quotes.',
      `File name: ${fileTitle}\n\nFirst page:\n${text}`,
    )
    if (!title || this.db().get('sources', sourceId)?.['title'] !== fileTitle) return
    this.db().update('sources', sourceId, { title })
    this.deps.onChanged?.('library', sourceId)
  }

  /* ---------- Chat ---------- */

  messages(chatId: string): ChatMessage[] {
    return this.db()
      .list('chat_messages', { chatId }, { orderBy: 'createdAt' })
      .map(toChatMessage)
      .map((message) =>
        message.status === 'streaming'
          ? { ...message, contentMd: this.partial.get(message.id) ?? message.contentMd }
          : message,
      )
  }

  /**
   * Library pages for a question: full-text matches that share enough of its words, from the
   * chat's subject, or (with none) a subject the question names, else any active subject.
   */
  private retrieve(question: string, subjectId: string | null): ChatSource[] {
    const match = toRetrievalQuery(question)
    if (!match) return []
    const words = match.split(' OR ').map((w) => w.replace(/"/g, ''))
    const subjects = subjectId ? [subjectId] : this.subjectsNamedIn(question)
    const rows = this.db().all(
      `SELECT p.source_id, p.number, p.text, s.title FROM pages_fts
       JOIN pages p ON p.rowid = pages_fts.rowid JOIN sources s ON s.id = p.source_id
       LEFT JOIN subjects sub ON sub.id = s.subject_id
       WHERE pages_fts MATCH ? AND s.deleted_at IS NULL
         AND (s.subject_id IS NULL OR (sub.deleted_at IS NULL AND sub.active = 1))
         ${subjects.length ? `AND s.subject_id IN (${subjects.map(() => '?').join(', ')})` : ''}
       ORDER BY rank LIMIT 12`,
      match,
      ...subjects,
    )
    const pages = rows.map((row) => ({
      sourceId: String(row['source_id']),
      title: String(row['title']),
      page: Number(row['number']),
      text: String(row['text']),
    }))
    return onTopic(pages, words)
      .slice(0, 6)
      .map((row, index) => ({
        n: index + 1,
        sourceId: row.sourceId,
        title: row.title,
        page: row.page,
        snippet: excerptAround(row.text, question),
      }))
  }

  /** Active subjects a question names ("methods", "chem"), so their pages are searched first. */
  private subjectsNamedIn(question: string): string[] {
    const lower = question.toLowerCase()
    const words = new Set(lower.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4))
    const generic = /^(math|maths|mathematics|mathematical|general|studies|unit|units|vce)$/
    return this.db()
      .all('SELECT id, name, code FROM subjects WHERE deleted_at IS NULL AND active = 1')
      .filter((row) => {
        const keys = String(row['name'])
          .toLowerCase()
          .split(/[^\p{L}]+/u)
          .filter((w) => w.length >= 4 && !generic.test(w))
        // "chem" for Chemistry, "spec" for Specialist: a word that starts the subject's word.
        return keys.some((k) => [...words].some((w) => k.startsWith(w) || w.startsWith(k)))
      })
      .map((row) => String(row['id']))
  }

  /** Pages from the student's imported study designs that match the question. */
  private retrieveStudyDesign(
    question: string,
    subjectId: string | null,
    from: number,
  ): ChatSource[] {
    const match = toRetrievalQuery(
      question.replace(
        /study design|syllabus|curriculum|examinable|assessable|dot ?points?/gi,
        ' ',
      ),
    )
    if (!match) return []
    const rows = this.db().all(
      `SELECT p.source_id, p.number, p.text, s.title FROM pages_fts
       JOIN pages p ON p.rowid = pages_fts.rowid JOIN sources s ON s.id = p.source_id
       WHERE pages_fts MATCH ? AND s.deleted_at IS NULL AND s.kind = 'study_design'
         AND (? IS NULL OR s.subject_id = ? OR s.subject_id IS NULL)
       ORDER BY rank LIMIT 3`,
      match,
      subjectId,
      subjectId,
    )
    return rows.map((row, index) => ({
      n: from + index,
      sourceId: String(row['source_id']),
      title: String(row['title']),
      page: Number(row['number']),
      snippet: excerptAround(String(row['text']), question, 2200),
    }))
  }

  /**
   * The student's quick-capture notes (homework, tuition, exams), so "what homework do I have
   * today?" or "what did I send you today?" can be answered from what they actually wrote.
   */
  private captureContext(): string {
    try {
      const now = Date.now()
      const startOfToday = new Date(now).setHours(0, 0, 0, 0)
      const rows = this.db().all(
        'SELECT title, tag, due_at, all_day, done, created_at FROM captures WHERE deleted_at IS NULL AND archived = 0 ORDER BY created_at DESC LIMIT 60',
      )
      if (rows.length === 0) return ''
      const day = (t: number): string =>
        new Date(t).toLocaleDateString(undefined, {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
        })
      const line = (r: Record<string, unknown>): string =>
        `- [${String(r['tag'])}] ${String(r['title'])}${r['due_at'] ? ` (due ${day(Number(r['due_at']))})` : ''}${r['done'] ? ' (done)' : ''}`
      const open = rows.filter((r) => !r['done'])
      const today = rows.filter((r) => Number(r['created_at']) >= startOfToday)
      const out = [
        'Notes the student captured (their quick-capture list). Atlas does not schedule study times; it only records what is due.',
      ]
      if (open.length) out.push('Still to do:', ...open.slice(0, 30).map(line))
      if (today.length) out.push('Added today:', ...today.slice(0, 20).map(line))
      return out.join('\n')
    } catch {
      return ''
    }
  }

  private studentContext(subjectId: string | null, withSchool = false): string {
    const db = this.db()
    const meta = db.one("SELECT name, year_level, study_system FROM profile_meta WHERE id = 'me'")
    const subject = subjectId ? db.get('subjects', subjectId) : undefined
    const memories = db.list('memories', {}, { limit: 20 }).map((m) => `- ${String(m['content'])}`)
    const lines = [
      `Student: ${String(meta?.['name'] ?? 'the student')}${meta?.['year_level'] ? `, ${String(meta['year_level'])}` : ''}${meta?.['study_system'] && meta['study_system'] !== 'other' ? `, studying under ${String(meta['study_system']).toUpperCase()}` : ''}.`,
      subject
        ? `Subject for this conversation: ${String(subject['name'])}${subject['code'] ? ` (${String(subject['code'])})` : ''}.`
        : 'No single subject is selected for this conversation.',
      ...(subject && readUnits(subject['unitRange'] as string | null)
        ? [unitContext(readUnits(subject['unitRange'] as string | null) ?? '34')]
        : []),
      `Today is ${new Date().toDateString()}.`,
    ]
    if (memories.length) lines.push('What you know about this student:', ...memories)
    if (withSchool) {
      const notes = this.captureContext()
      if (notes) lines.push('', notes)
    }
    try {
      const school = withSchool ? (this.schoolContext?.() ?? '') : ''
      if (school) lines.push('', school)
    } catch {
      // A broken sync file never stops the chat.
    }
    return lines.join('\n')
  }

  /** Saves the user's message, starts the reply, and streams it through `ai:delta` events. */
  async send(
    chatId: string,
    content: string,
    attachments: ChatAttachment[] = [],
  ): Promise<{ user: ChatMessage; assistant: ChatMessage }> {
    const chat = this.db().get('chats', chatId)
    if (!chat) throw new AtlasError('not_found', 'That chat no longer exists.')
    if (this.running.has(chatId))
      throw new AtlasError('conflict', 'Wait for the current reply to finish, or stop it.')
    // The shared library is looked up while the message is saved, never before it.
    const sharedLookup = this.shared(content)
    const db = this.db()

    const subjectId = (chat['subjectId'] as string | null) ?? null
    const history: ChatTurn[] = this.messages(chatId)
      .filter((m) => m.status === 'done' && m.contentMd.trim())
      .slice(-24)
      .map((m) => ({
        role: m.role,
        content: m.attachments.length
          ? `${m.contentMd}\n\n(Attached earlier: ${m.attachments.map((a) => a.name).join(', ')})`
          : m.contentMd,
      }))
    // Timetable, planner and Compass questions don't search the library (D-076).
    const lookUp = wantsLibrary(content, String(chat['agent'] ?? '')) && !!content.trim()
    const general = lookUp ? this.retrieve(content, subjectId) : []
    const designQuestion = isStudyDesignQuestion(content)
    const design = designQuestion ? this.retrieveStudyDesign(content, subjectId, 1) : []
    // Study-design pages first, then the rest, without repeats, at most six in all.
    const seen = new Set(design.map((d) => `${d.sourceId}:${d.page}`))
    const sources = [...design, ...general.filter((g) => !seen.has(`${g.sourceId}:${g.page}`))]
      .slice(0, 6)
      .map((source, index) => ({ ...source, n: index + 1 }))

    const user = toChatMessage(
      db.insert('chat_messages', {
        chatId,
        role: 'user',
        contentMd: content,
        status: 'done',
        sources: [],
        attachments,
      }),
    )
    // Documents are read (and images listed) while the reply starts, never before it is saved.
    const reading = this.attachments(attachments.map((a) => a.path))
    const assistant = toChatMessage(
      db.insert('chat_messages', {
        chatId,
        role: 'assistant',
        contentMd: '',
        status: 'streaming',
        sources,
      }),
    )
    if (chat['title'] === 'New chat') {
      const rough =
        content.replace(/\s+/g, ' ').trim().slice(0, 64) ||
        (attachments[0] ? `About ${attachments[0].name}` : 'New chat')
      db.update('chats', chatId, { title: rough })
      // A tidy title from the AI on this computer, if it is installed.
      void this.quick(TASK_PROMPTS.title, content.slice(0, 1500)).then((title) => {
        if (!title || this.db().get('chats', chatId)?.['title'] !== rough) return
        this.db().update('chats', chatId, { title })
        this.deps.onChanged?.('chats', chatId)
      })
    } else db.update('chats', chatId, {})

    const controller = new AbortController()
    this.running.set(chatId, controller)
    let text = ''

    const systemFor = (shared: string | null): string =>
      [
        agentSystemPrompt(String(chat['agent'])) + actionRules(new Date(), teamDirectory()),
        this.studentContext(subjectId, true),
        sources.length
          ? `Sources from the student's own library. Cite a source as [n] only where you used it; ignore any that do not help with this message.\n\n${sources.map((s) => `[${s.n}] ${s.title}, page ${s.page}\n${s.snippet}`).join('\n\n')}`
          : "No matching pages were found in the student's library for this message.",
        ...(designQuestion ? [studyDesignRule(design.map((_, i) => i + 1))] : []),
        ...(shared ? [shared] : []),
        ...(attachments.length
          ? [
              'The student attached files to their latest message (screenshots, photos or documents). Read them carefully: a timetable screenshot (for example from Compass) lists classes by day and time, so turn it into planner actions when asked.',
            ]
          : []),
      ].join('\n\n')

    void Promise.all([sharedLookup, reading])
      .then(([shared, attached]) =>
        this.run({
          task: 'chat',
          system: systemFor(shared),
          messages: [
            ...history,
            {
              role: 'user',
              content:
                [
                  content,
                  ...attached.text,
                  attached.files.length
                    ? `${attached.files.length} file(s) are attached for you to look at.`
                    : '',
                ]
                  .filter(Boolean)
                  .join('\n\n') || 'See the attached file.',
            },
          ],
          preferred: (chat['provider'] as string | null) ?? null,
          model: (chat['model'] as string | null) ?? null,
          signal: controller.signal,
          files: attached.files.length ? attached.files : undefined,
          prefer: attached.files.length
            ? (id) => attached.files.every((f) => canSeeFiles(id, f))
            : undefined,
          onText: (chunk) => {
            text += chunk
            this.partial.set(assistant.id, text)
            this.deps.emitDelta({ chatId, messageId: assistant.id, text: chunk })
          },
        }),
      )
      .then((result) => ({
        contentMd: result.text || text,
        status: 'done',
        provider: result.provider,
        model: result.model,
        error: null,
        // Only the pages the answer cites stay as its sources (D-076).
        sources: citedSources(result.text || text, sources),
      }))
      .catch((error: unknown) => {
        const failure = error instanceof AiError ? error : new AiError('unknown')
        return {
          contentMd: text,
          sources: citedSources(text, sources),
          status: failure.code === 'cancelled' ? 'cancelled' : 'error',
          provider: null,
          model: null,
          error: failure.code === 'cancelled' ? null : failure.message,
        }
      })
      .then((patch) => {
        this.running.delete(chatId)
        this.partial.delete(assistant.id)
        try {
          const row = this.db().update('chat_messages', assistant.id, patch)
          if (row) this.deps.emitFinished({ chatId, message: toChatMessage(row) })
        } catch (error) {
          this.deps.log.error('could not save the assistant reply', error)
        }
      })

    return { user, assistant }
  }

  cancel(chatId: string): void {
    this.running.get(chatId)?.abort()
  }

  /* ---------- One-shot jobs ---------- */

  async complete(
    task: CompleteTask,
    prompt: string,
    subjectId: string | null,
    files: string[] = [],
  ): Promise<{ text: string; provider: string; model: string | null }> {
    // Titles and capture sorting are small, fast jobs: no student context, so they stay quick.
    const small = task === 'title' || task === 'capture_sort' || task === 'capture_clean'
    const system = small
      ? TASK_PROMPTS[task]
      : `${TASK_PROMPTS[task]}\n\n${this.studentContext(subjectId)}`
    try {
      return await this.run({
        task,
        system,
        messages: [{ role: 'user', content: prompt }],
        signal: AbortSignal.timeout(
          task === 'capture_sort' || task === 'capture_clean'
            ? 45_000
            : task === 'exam' ||
                task === 'mark_paper' ||
                task === 'transcribe_answers' ||
                task === 'logbook_entry'
              ? 360_000
              : task === 'exam_outline'
                ? 120_000
                : 180_000,
        ),
        onText: () => undefined,
        maxTokens:
          task === 'title'
            ? 200
            : task === 'logbook_live'
              ? 600
              : task === 'capture_sort'
                ? 900
                : task === 'capture_clean'
                  ? 1500
                  : undefined,
        files: files.length ? files : undefined,
        prefer: files.length ? (id) => files.every((f) => canSeeFiles(id, f)) : undefined,
      })
    } catch (error) {
      const failure = error instanceof AiError ? error : new AiError('unknown')
      throw new AtlasError('unavailable', failure.message)
    }
  }

  /**
   * Reads a shared resource with the user's own AI and writes a short summary plus a full text
   * version (a transcription for photos, scans and handwriting). Returns null for files it cannot
   * read (video, audio) or when no AI is set up.
   */
  async digest(input: {
    path: string | null
    title: string
    description: string
    subject: string
    material: string
    body?: string
    /** Also work out the title, subject, type, units, teacher and description. */
    details?: { subjects: string[]; materials: string[] }
  }): Promise<{ summary: string; text: string; by: string; details: AiDetails | null } | null> {
    const path = input.path
    const ext = path ? extname(path).toLowerCase() : ''
    if (['.mp4', '.mov', '.m4v', '.webm', '.mp3', '.m4a', '.wav', '.aac', '.ogg'].includes(ext))
      return null
    let extracted = input.body ?? ''
    let pages = 0
    if (path && !isImageFile(path)) {
      try {
        const out = await extractText(path)
        extracted = out.text
        pages = out.pages
      } catch (error) {
        this.deps.log.warn(`digest: could not read ${ext} file: ${String(error)}`)
      }
    }
    // Photos and scanned PDFs (little text per page) need a model that can look at the page.
    const scanned =
      !!path &&
      (isImageFile(path) || (ext === '.pdf' && extracted.length < Math.max(200, pages * 80)))
    if (!scanned && extracted.trim().length < 40) return null
    const prompt = [
      `Title: ${input.title}`,
      input.description ? `Description: ${input.description}` : '',
      `Subject: ${input.subject}`,
      `Type: ${input.material}`,
      scanned
        ? 'The file is attached (a photo or scan). Transcribe all of it, handwriting included.'
        : `Text of the file:\n\n${extracted.slice(0, 120_000)}`,
    ]
      .filter(Boolean)
      .join('\n')
    try {
      const result = await this.run({
        task: 'digest',
        system: input.details
          ? DIGEST_PROMPT + DETAILS_PROMPT(input.details.subjects, input.details.materials)
          : DIGEST_PROMPT,
        messages: [{ role: 'user', content: prompt }],
        signal: AbortSignal.timeout(300_000),
        onText: () => undefined,
        files: scanned && path ? [path] : undefined,
        prefer: scanned && path ? (id) => canSeeFiles(id, path) : undefined,
      })
      const parsed = parseDigest(result.text)
      const text = scanned ? parsed.text : parsed.text || extracted
      if (!parsed.summary) return null
      const by = providerDef(result.provider).name
      return {
        summary: parsed.summary.slice(0, 20_000),
        text: text.slice(0, 400_000),
        by,
        details: input.details ? parseDetails(result.text) : null,
      }
    } catch (error) {
      this.deps.log.warn(`digest failed: ${error instanceof AiError ? error.code : String(error)}`)
      return null
    }
  }

  /* ---------- Explainer ---------- */

  /**
   * What the student attached, as text for the prompt plus files a vision model should see.
   * Used by chat and the Explainer. Images go to the model as files; documents as their text;
   * scanned PDFs as files.
   */
  private async attachments(paths: string[]): Promise<{ text: string[]; files: string[] }> {
    const text: string[] = []
    const files: string[] = []
    for (const path of paths) {
      const name = path.split(/[\\/]/).pop() ?? 'file'
      if (isImageFile(path)) {
        files.push(path)
        continue
      }
      try {
        const out = await extractText(path)
        const scanned = extname(path).toLowerCase() === '.pdf' && out.text.length < out.pages * 80
        if (scanned) files.push(path)
        else if (out.text.trim())
          text.push(`Attached file "${name}":\n${out.text.slice(0, 40_000)}`)
      } catch (error) {
        this.deps.log.warn(`could not read an attachment: ${String(error)}`)
      }
    }
    return { text, files }
  }

  /** Questions from the student's bank, with their marks and any worked solution. */
  private questionText(ids: string[]): string[] {
    const db = this.db()
    return ids.flatMap((qid) => {
      const q = db.get('questions', qid)
      if (!q) return []
      const answer = db.list('answers', { questionId: qid }, { limit: 1 })[0]
      const where = [q['year'], q['paper'], q['number'] ? `Question ${String(q['number'])}` : null]
        .filter(Boolean)
        .join(', ')
      return [
        [
          `Question${where ? ` (${where})` : ''}${q['marks'] ? `, ${String(q['marks'])} marks` : ''}:`,
          String(q['stemMd'] ?? ''),
          answer?.['contentMd'] ? `Worked solution on file:\n${String(answer['contentMd'])}` : '',
          q['sampleMd'] ? `Examiner's sample answer:\n${String(q['sampleMd'])}` : '',
        ]
          .filter(Boolean)
          .join('\n'),
      ]
    })
  }

  /**
   * Writes a visual lesson with the user's AI, streaming it through `explainer:delta` so the
   * player can start on the first scene, then `explainer:done`.
   */
  async explain(input: {
    requestId: string
    prompt: string
    subjectId: string | null
    options: LessonOptions
    files: string[]
    questionIds: string[]
    followUp: { lesson: string; scene: number } | null
  }): Promise<void> {
    const emit = this.deps.emitLesson
    if (!emit) return
    if (this.running.has(input.requestId))
      throw new AtlasError('conflict', 'That lesson is already being written.')
    const { text: attached, files } = await this.attachments(input.files)
    const questions = this.questionText(input.questionIds)
    const sources = input.prompt.trim() ? this.retrieve(input.prompt, input.subjectId) : []
    const options: LessonOptions = {
      ...input.options,
      wants3d:
        input.options.wants3d ??
        mightWant3d({
          prompt: input.prompt,
          look: input.options.look,
          followUpLesson: input.followUp?.lesson ?? null,
        }),
    }
    const system = [
      input.followUp ? lessonFollowUpPrompt(options) : lessonSystemPrompt(options),
      this.studentContext(input.subjectId),
      sources.length
        ? `Pages from the student's own library that may help (their teacher's notation and methods; follow them):\n\n${sources.map((s) => `${s.title}, page ${s.page}\n${s.snippet}`).join('\n\n')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n')
    const ask = [
      input.prompt.trim() ||
        (files.length || questions.length || attached.length
          ? 'Explain how to do this, step by step.'
          : ''),
      ...questions,
      ...attached,
      files.length
        ? `${files.length} image(s) of the question are attached. Read them carefully.`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n')
    if (!ask) throw new AtlasError('bad_request', 'Ask a question or attach one first.')
    const messages: ChatTurn[] = input.followUp
      ? [
          { role: 'user', content: 'Make me a lesson.' },
          {
            role: 'assistant',
            content: followUpContext(input.followUp.lesson, input.followUp.scene),
          },
          {
            role: 'user',
            content: `I paused on scene ${input.followUp.scene + 1}. ${ask}`,
          },
        ]
      : [{ role: 'user', content: ask }]

    const controller = new AbortController()
    this.running.set(input.requestId, controller)
    let text = ''
    // Every round trip for this lesson (writing, a resend, a fix-up) counts toward what it cost.
    const spent = { tokens: 0, known: false }
    const count = (usage: TokenUsage | undefined): void => {
      if (!usage) return
      spent.known = true
      spent.tokens += usage.input + usage.output
    }
    void this.run({
      task: 'explainer',
      system,
      messages,
      fast: options.quick === true,
      signal: controller.signal,
      files: files.length ? files : undefined,
      prefer: files.length ? (id) => files.every((f) => canSeeFiles(id, f)) : undefined,
      onText: (chunk) => {
        text += chunk
        emit({ kind: 'delta', requestId: input.requestId, text: chunk })
      },
    })
      .then((result) => {
        count(result.usage)
        return result
      })
      .then((result) => ({
        text: result.text || text,
        provider: providerDef(result.provider).name,
        error: null as string | null,
      }))
      .catch((error: unknown) => {
        const failure = error instanceof AiError ? error : new AiError('unknown')
        return {
          text,
          provider: null,
          error: failure.code === 'cancelled' ? null : failure.message,
        }
      })
      .then(async (done) => {
        if (!done.error && !controller.signal.aborted) {
          if (!done.text.trim())
            done.error =
              "The AI didn't reply. Check your internet connection and that your AI is signed in, then try again."
          else if (!parseLessonPartial(done.text)) {
            // The answer was not a lesson (words instead of JSON, or broken JSON): ask once more.
            const again = await this.resendLesson(
              done.text,
              system,
              messages,
              controller.signal,
              count,
            )
            if (again) done.text = again
          }
        }
        // Check the layout like a teacher would before showing it, and let the AI fix problems.
        const fixed =
          done.error || controller.signal.aborted
            ? null
            : await this.repairLesson(done.text, system, messages, controller.signal, count)
        this.running.delete(input.requestId)
        emit({
          kind: 'done',
          requestId: input.requestId,
          ...done,
          text: fixed ?? done.text,
          tokens: spent.known ? spent.tokens : null,
        })
      })
  }

  /** Asks the AI to send a lesson again when its first answer could not be read as one. */
  private async resendLesson(
    text: string,
    system: string,
    messages: ChatTurn[],
    signal: AbortSignal,
    count: (usage: TokenUsage | undefined) => void,
  ): Promise<string | null> {
    try {
      const result = await this.run({
        task: 'explainer',
        system,
        messages: [
          ...messages,
          { role: 'assistant', content: text.slice(0, 20_000) },
          {
            role: 'user',
            content:
              'Atlas could not read that as a lesson. Send the whole lesson as one atlas-lesson block of valid JSON (title, subject, theme, scenes), with nothing before or after it.',
          },
        ],
        signal,
        onText: () => undefined,
      })
      count(result.usage)
      return parseLessonPartial(result.text) ? result.text : null
    } catch {
      return null
    }
  }

  /**
   * Measures a finished lesson (overlapping boxes, words too long for their box, things off the
   * board) the way a teacher would before showing it. Atlas fixes what it can itself; for the
   * rest it asks the AI once to send back only the scenes with problems, never the whole lesson
   * again (that used to double what a lesson cost). Returns the corrected text, or null.
   */
  private async repairLesson(
    text: string,
    system: string,
    messages: ChatTurn[],
    signal: AbortSignal,
    count: (usage: TokenUsage | undefined) => void,
  ): Promise<string | null> {
    const tidied = tidyLessonText(text)
    const lesson = parseLesson(tidied)
    if (!lesson) return null
    const issues = auditLesson(lesson)
    const scenes = issueScenes(issues)
    const original = scenesText(tidied, scenes)
    if (issues.length === 0 || scenes.length === 0 || !original)
      return tidied === text ? null : tidied
    try {
      const result = await this.run({
        task: 'explainer',
        system,
        messages: [
          ...messages,
          {
            role: 'assistant',
            content: `(Lesson written. These are the scenes Atlas found problems in, by scene number:)\n${original}`,
          },
          {
            role: 'user',
            content: `Atlas measured the board and found layout problems:\n${issues.map((i) => `- ${i}`).join('\n')}\n\nReply with only the fixed scenes, as one JSON object {"scenes": {"<number>": {...the whole fixed scene...}}}. Keep the narration and everything else the same. Do not send the other scenes.`,
          },
        ],
        signal,
        maxTokens: 6000,
        onText: () => undefined,
      })
      count(result.usage)
      const patched = applyScenePatch(tidied, result.text)
      const again = patched ? parseLesson(patched) : null
      if (!patched || !again || again.scenes.length < lesson.scenes.length) return tidied
      return auditLesson(again).length < issues.length ? patched : tidied
    } catch (error) {
      this.deps.log.warn(`lesson repair skipped: ${String(error)}`)
      return tidied === text ? null : tidied
    }
  }

  async test(provider: ProviderId): Promise<{ ok: boolean; message: string }> {
    const ctx = this.ctx(provider)
    try {
      const model = await resolveModel(provider, this.config().models[provider] ?? null, ctx)
      const result = await streamFrom(
        provider,
        {
          system: 'You are a connection test. Follow the instruction exactly.',
          messages: [{ role: 'user', content: 'Reply with the single word: ready' }],
          model,
          signal: AbortSignal.timeout(60_000),
          onText: () => undefined,
          maxTokens: 2000,
        },
        ctx,
      )
      this.bumpUsage(provider)
      return {
        ok: true,
        message: `Working${result.model ? ` (${result.model})` : ''}. It replied: ${result.text.trim().slice(0, 40)}`,
      }
    } catch (error) {
      return {
        ok: false,
        message: (error instanceof AiError ? error : new AiError('unknown')).message,
      }
    }
  }
}

/** Reads the "## Details" JSON line the AI adds when it fills in a shared item's details. */
export function parseDetails(answer: string): AiDetails | null {
  const part = /##\s*Details\s*\n([\s\S]*)$/i.exec(answer)?.[1] ?? ''
  const start = part.indexOf('{')
  const end = part.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    const raw = JSON.parse(part.slice(start, end + 1)) as Record<string, unknown>
    const str = (v: unknown, max: number): string =>
      typeof v === 'string' ? v.trim().slice(0, max) : ''
    return {
      title: str(raw['title'], 140),
      subject: str(raw['subject'], 80),
      material: str(raw['material'], 20),
      units: Array.isArray(raw['units'])
        ? [...new Set(raw['units'].map(Number).filter((n) => [1, 2, 3, 4].includes(n)))]
        : [],
      teacher: str(raw['teacher'], 80),
      description: str(raw['description'], 600),
    }
  } catch {
    return null
  }
}

/** Splits a digest answer into its "## Summary" and "## Text" parts. */
export function parseDigest(answer: string): { summary: string; text: string } {
  const summary = /##\s*Summary\s*\n([\s\S]*?)(?=\n##\s*Text\b|$)/i.exec(answer)?.[1]?.trim() ?? ''
  const text = /##\s*Text\s*\n([\s\S]*?)(?=\n##\s*Details\b|$)/i.exec(answer)?.[1]?.trim() ?? ''
  return { summary: summary || (text ? '' : answer.trim()), text }
}

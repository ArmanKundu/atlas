import { stashedFile } from '../../feedback'
import { join } from 'node:path'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { randomBytes } from 'node:crypto'
import { BrowserWindow, dialog } from 'electron'
import { EXAM_PAGE_SLUG } from '@shared/constants'
import { AtlasError } from '@shared/errors'
import {
  ENTITIES,
  ProfileMetaSchema,
  StudyGoalsSchema,
  type EntityName,
  type ProfileMeta,
} from '@shared/models'
import type { AiService } from '../../ai/service'
import type { CalendarSync } from '../../calendar/sync'
import type { Database, Row } from '../../db/database'
import {
  getPages,
  importPaths,
  IMPORTABLE_EXTENSIONS,
  readSourceFile,
  removeSource,
  savePages,
  search,
} from '../../library'
import type { Logger } from '../../log'
import type { PrefsStore } from '../../prefs'
import type { ProfileManager } from '../../profiles'
import { computeStats } from '../../stats'
import type { IpcRegistry } from '../registry'

const MIME: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  heic: 'image/heic',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
}

/** A file's type from its extension, for the chip shown on the message. */
function mimeFor(name: string): string {
  return MIME[name.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream'
}

export interface DataHandlerDeps {
  registry: IpcRegistry
  profiles: ProfileManager
  prefs: PrefsStore
  ai: AiService
  calendar: CalendarSync
  log: Logger
  emit: {
    profileChanged: (activeId: string | null) => void
    libraryChanged: (sourceId: string | null) => void
    /** Rows or settings were written; every open window refreshes what shows them. */
    dataChanged: (keys: string[]) => void
  }
  /** Opens a hidden copy of the app at `hash` and prints it to PDF. */
  printRoute: (hash: string) => Promise<Buffer>
  /** Puts a paper and its solutions online for the cover QR code; false when it cannot. */
  publishExamPage?: (input: {
    slug: string
    meta: { title: string; subject: string; minutes: number }
    files: { name: 'paper.pdf' | 'solutions.pdf'; bytes: Buffer }[]
  }) => Promise<boolean>
}

function readMeta(db: Database): ProfileMeta {
  const row = db.one("SELECT * FROM profile_meta WHERE id = 'me'")
  if (!row) throw new AtlasError('not_found', 'This profile has no details yet.')
  let goals: unknown
  try {
    goals = JSON.parse(String(row['study_goals'] ?? '{}'))
  } catch {
    goals = {}
  }
  return ProfileMetaSchema.parse({
    name: row['name'],
    yearLevel: row['year_level'] ?? null,
    school: row['school'] ?? null,
    examYear: row['exam_year'] ?? null,
    studySystem: row['study_system'],
    avatarColour: row['avatar_colour'],
    avatarAccessory: row['avatar_accessory'],
    onboardingDone: row['onboarding_done'] === 1,
    onboardingStep: row['onboarding_step'],
    studyGoals: StudyGoalsSchema.parse(goals),
  })
}

const META_COLUMNS: Record<keyof ProfileMeta, string> = {
  name: 'name',
  yearLevel: 'year_level',
  school: 'school',
  examYear: 'exam_year',
  studySystem: 'study_system',
  avatarColour: 'avatar_colour',
  avatarAccessory: 'avatar_accessory',
  onboardingDone: 'onboarding_done',
  onboardingStep: 'onboarding_step',
  studyGoals: 'study_goals',
}

export function registerDataHandlers(deps: DataHandlerDeps): void {
  const { registry, profiles, prefs, ai, emit } = deps
  const db = (): Database => profiles.db()
  const filesDir = (): string => {
    const current = profiles.current
    if (!current) throw new AtlasError('unavailable', 'Open a profile first.')
    return profiles.filesDir(current.id)
  }

  /* ---------- Profiles ---------- */

  registry.handle('profile:list', () => profiles.list())

  registry.handle('profile:create', async (input) => {
    const summary = profiles.create(input)
    deps.calendar.start()
    await prefs.set({ lastProfileId: summary.id })
    emit.profileChanged(summary.id)
    return summary
  })

  registry.handle('profile:unlock', async ({ id, password }) => {
    const summary = profiles.unlock(id, password)
    deps.calendar.start()
    await prefs.set({ lastProfileId: summary.id })
    emit.profileChanged(summary.id)
    return summary
  })

  registry.handle('profile:lock', () => {
    profiles.lock()
    emit.profileChanged(null)
  })

  registry.handle('profile:meta', () => (profiles.current ? readMeta(db()) : null))

  registry.handle('profile:updateMeta', (patch) => {
    const database = db()
    const entries = Object.entries(patch) as [keyof ProfileMeta, unknown][]
    database.tx(() => {
      for (const [key, value] of entries) {
        const column = META_COLUMNS[key]
        const stored =
          key === 'studyGoals'
            ? JSON.stringify(value)
            : typeof value === 'boolean'
              ? value
                ? 1
                : 0
              : (value as string | number | null)
        database.run(
          `UPDATE profile_meta SET ${column} = ?, updated_at = ? WHERE id = 'me'`,
          stored,
          Date.now(),
        )
      }
    })
    if (typeof patch.name === 'string') profiles.rename(patch.name)
    return readMeta(database)
  })

  registry.handle('profile:exportAll', async () => {
    const window = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
    const options = {
      title: 'Choose where to save the export',
      properties: ['openDirectory', 'createDirectory'] as ('openDirectory' | 'createDirectory')[],
    }
    const picked = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options)
    const target = picked.filePaths[0]
    if (picked.canceled || !target) return null
    return { path: profiles.exportAll(target) }
  })

  registry.handle('backup:list', () => profiles.listBackups())
  registry.handle('backup:create', () => profiles.backupNow())
  registry.handle('backup:restore', ({ file }) => {
    profiles.restore(file)
    emit.profileChanged(profiles.current?.id ?? null)
  })

  /* ---------- Generic data access ---------- */

  const spec = (entity: EntityName): (typeof ENTITIES)[EntityName] => ENTITIES[entity]

  registry.handle('db:list', ({ entity, where, orderBy, desc, limit }) =>
    db().list(spec(entity).table, where ?? {}, { orderBy, desc, limit }),
  )

  registry.handle('db:get', ({ entity, id }) => db().get(spec(entity).table, id) ?? null)

  registry.handle('db:create', ({ entity, values }) => {
    const definition = spec(entity)
    if (!definition.create)
      throw new AtlasError('forbidden', 'Those are added by importing a file.')
    const parsed = definition.input.safeParse(values)
    if (!parsed.success)
      throw new AtlasError(
        'bad_request',
        'Some of those details are not valid. Check them and try again.',
      )
    const created = db().insert(definition.table, parsed.data as Row)
    emit.dataChanged([entity])
    return created
  })

  registry.handle('db:update', ({ entity, id, patch }) => {
    const definition = spec(entity)
    const parsed = definition.input.partial().safeParse(patch)
    if (!parsed.success)
      throw new AtlasError(
        'bad_request',
        'Some of those details are not valid. Check them and try again.',
      )
    // `partial()` still applies defaults for missing keys; keep only what the caller sent.
    const sent = Object.fromEntries(
      Object.entries(parsed.data as Row).filter(([key]) => key in patch),
    )
    const row = db().update(definition.table, id, sent)
    if (!row) throw new AtlasError('not_found', 'That item no longer exists.')
    emit.dataChanged([entity])
    return row
  })

  registry.handle('db:remove', ({ entity, id }) => {
    db().remove(spec(entity).table, id)
    emit.dataChanged([entity])
  })

  registry.handle('settings:get', ({ key }) => db().getSetting<unknown>(key, null))
  registry.handle('settings:set', ({ key, value }) => {
    db().setSetting(key, value)
    emit.dataChanged([`setting:${key}`])
  })
  registry.handle('stats:summary', () => computeStats(db()))

  /* ---------- Library ---------- */

  registry.handle('library:pickAndImport', async ({ subjectId, kind }) => {
    const window = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
    const options = {
      title: 'Import resources',
      properties: ['openFile', 'multiSelections'] as ('openFile' | 'multiSelections')[],
      filters: [{ name: 'Documents', extensions: IMPORTABLE_EXTENSIONS }],
    }
    const picked = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options)
    if (picked.canceled || picked.filePaths.length === 0) return []
    const rows = await importPaths(db(), filesDir(), { subjectId, paths: picked.filePaths, kind })
    emit.libraryChanged(null)
    tidyTitles(rows)
    return rows
  })

  /** Text files have their pages straight away; PDFs get a title once their text is read. */
  const tidyTitles = (rows: Row[]): void => {
    for (const row of rows)
      if (row['ingestStatus'] === 'ready')
        void ai.titleSource(String(row['id']), String(row['title'] ?? ''))
  }

  registry.handle('library:importPaths', async ({ subjectId, paths, kind }) => {
    const rows = await importPaths(db(), filesDir(), { subjectId, paths, kind })
    emit.libraryChanged(null)
    tidyTitles(rows)
    return rows
  })

  registry.handle('library:fileBytes', ({ sourceId }) => readSourceFile(db(), filesDir(), sourceId))

  registry.handle('library:savePages', ({ sourceId, pages }) => {
    savePages(db(), sourceId, pages)
    emit.libraryChanged(sourceId)
    const row = db().get('sources', sourceId)
    if (row) void ai.titleSource(sourceId, String(row['title'] ?? ''))
  })

  registry.handle('library:setStatus', ({ sourceId, status, error }) => {
    db().update('sources', sourceId, { ingestStatus: status, ingestError: error ?? null })
    emit.libraryChanged(sourceId)
  })

  registry.handle('library:pages', ({ sourceId }) => getPages(db(), sourceId))

  registry.handle('library:remove', async ({ sourceId }) => {
    await removeSource(db(), filesDir(), sourceId)
    emit.libraryChanged(sourceId)
  })

  registry.handle('search:query', (input) => search(db(), input))

  /* ---------- AI ---------- */

  registry.handle('ai:status', () => ai.statuses())
  registry.handle('ai:agents', async () => (await import('../../ai/prompts/agents')).listAgents())
  registry.handle('ai:config', () => ai.config())
  registry.handle('ai:setConfig', (patch) => ai.setConfig(patch))
  registry.handle('ai:setKey', ({ provider, key }) => ai.setKey(provider, key))
  registry.handle('ai:clearKey', ({ provider }) => ai.clearKey(provider))
  registry.handle('ai:models', async ({ provider }) => {
    try {
      return await ai.models(provider)
    } catch (error) {
      throw new AtlasError(
        'unavailable',
        error instanceof Error ? error.message : 'The model list could not be loaded.',
      )
    }
  })
  registry.handle('ai:test', ({ provider }) => ai.test(provider))
  registry.handle('ai:login', ({ provider }) => ai.login(provider))
  registry.handle('ai:messages', ({ chatId }) => ai.messages(chatId))
  registry.handle('ai:attach', async ({ path, bytes, name }) => {
    const data = bytes ?? (path ? await readFile(path) : null)
    if (!data) throw new AtlasError('bad_request', 'Nothing to attach.')
    if (data.byteLength > 40 * 1024 * 1024)
      throw new AtlasError('bad_request', 'That file is over 40 MB. Try a smaller one.')
    const safe = name.replace(/[^\w .()-]+/g, '').slice(0, 100) || 'file'
    const relative = join('attachments', `${Date.now()}-${randomBytes(3).toString('hex')}-${safe}`)
    await mkdir(join(filesDir(), 'attachments'), { recursive: true })
    await writeFile(join(filesDir(), relative), data)
    return {
      path: join(filesDir(), relative),
      name: name.slice(0, 300),
      mime: mimeFor(safe),
      size: data.byteLength,
    }
  })
  registry.handle('ai:send', ({ chatId, content, attachments }) =>
    ai.send(chatId, content, attachments),
  )
  registry.handle('ai:cancel', ({ chatId }) => ai.cancel(chatId))
  registry.handle('explainer:generate', (input) => {
    const database = db()
    const library = (input.sourceIds ?? []).flatMap((sourceId) => {
      const relative = database.get('sources', sourceId)?.['filePath']
      return typeof relative === 'string' ? [join(filesDir(), relative)] : []
    })
    return ai.explain({
      requestId: input.requestId,
      prompt: input.prompt,
      subjectId: input.subjectId ?? null,
      options: {
        subject: input.subject ?? null,
        level: input.level ?? null,
        style: input.style ?? 'clear',
        exam: input.exam ?? false,
        models3d: input.models3d ?? true,
        checks: input.checks ?? true,
        walkthrough: (input.walkthrough ?? false) || input.look === 'walkthrough',
        look: input.look ?? 'auto',
        sheetPages: input.sheetPages ?? 0,
        screen: input.screen ?? false,
        quick: input.quick ?? false,
      },
      files: [...(input.files ?? []), ...library],
      questionIds: input.questionIds ?? [],
      followUp: input.followUp ?? null,
    })
  })
  registry.handle('explainer:cancel', ({ requestId }) => ai.cancel(requestId))
  registry.handle('ai:complete', ({ task, prompt, subjectId, files }) =>
    ai.complete(
      task,
      prompt,
      subjectId ?? null,
      (files ?? []).map((f) => stashedFile(f)),
    ),
  )

  /* ---------- School calendar ---------- */

  registry.handle('calendar:status', () => deps.calendar.status())
  registry.handle('calendar:connect', ({ url }) => deps.calendar.connect(url))
  registry.handle('calendar:sync', () => deps.calendar.sync())
  registry.handle('calendar:disconnect', () => deps.calendar.disconnect())

  /* ---------- Exam builder ---------- */

  registry.handle('exam:exportPdf', async ({ examId, variant }) => {
    const exam = db().get('exams_generated', examId)
    if (!exam) throw new AtlasError('not_found', 'That exam no longer exists.')
    const suffix = variant === 'solutions' ? ' - solutions' : ''
    const safe = `${String(exam['title'])}${suffix}`.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Exam'
    const window = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
    const options = {
      title: 'Save PDF',
      defaultPath: `${safe}.pdf`,
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    }
    const picked = window
      ? await dialog.showSaveDialog(window, options)
      : await dialog.showSaveDialog(options)
    if (picked.canceled || !picked.filePath) return null
    let pdf: Buffer | null = null
    let online = false
    if (variant === 'paper' && deps.publishExamPage) {
      // The paper goes online with its solutions, and its cover gets a QR code to that page.
      try {
        const config = (exam['config'] ?? {}) as Record<string, unknown>
        const slug =
          typeof config['webSlug'] === 'string' && EXAM_PAGE_SLUG.test(config['webSlug'])
            ? config['webSlug']
            : randomBytes(12).toString('base64url')
        if (config['webSlug'] !== slug) {
          db().update('exams_generated', examId, { config: { ...config, webSlug: slug } })
        }
        const subjectId = (exam['subjectId'] as string | null) ?? null
        const subject = subjectId ? db().get('subjects', subjectId) : null
        const solutions = await deps.printRoute(`/print/exam/${examId}?variant=solutions`)
        const paper = await deps.printRoute(`/print/exam/${examId}?variant=paper&qr=1`)
        online = await deps.publishExamPage({
          slug,
          meta: {
            title: String(exam['title']),
            subject: String(subject?.['name'] ?? ''),
            minutes: Number(config['minutes'] ?? 0) || 0,
          },
          files: [
            { name: 'paper.pdf', bytes: paper },
            { name: 'solutions.pdf', bytes: solutions },
          ],
        })
        if (online) pdf = paper
      } catch (error) {
        deps.log.warn('exam page upload failed; saving the paper without a QR code', error)
      }
    }
    pdf ??= await deps.printRoute(`/print/exam/${examId}?variant=${variant}`)
    await writeFile(picked.filePath, pdf)
    return { path: picked.filePath, online }
  })

  registry.handle('feedback:pdf', async ({ id, name }) => {
    const safe = name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Feedback'
    const window = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
    const options = {
      title: 'Save feedback sheet',
      defaultPath: `${safe}.pdf`,
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    }
    const picked = window
      ? await dialog.showSaveDialog(window, options)
      : await dialog.showSaveDialog(options)
    if (picked.canceled || !picked.filePath) return null
    await writeFile(picked.filePath, await deps.printRoute(`/print/feedback/${id}`))
    return picked.filePath
  })

  registry.handle('exam:previewPdf', async ({ examId, variant }) => {
    if (!db().get('exams_generated', examId))
      throw new AtlasError('not_found', 'That exam no longer exists.')
    return new Uint8Array(await deps.printRoute(`/print/exam/${examId}?variant=${variant}`))
  })

  registry.handle('exam:toPaper', async ({ examId }) => {
    const exam = db().get('exams_generated', examId)
    if (!exam) throw new AtlasError('not_found', 'That exam no longer exists.')
    const config = (exam['config'] ?? {}) as Record<string, unknown>
    const known =
      typeof config['paperId'] === 'string' ? db().get('papers', config['paperId']) : null
    if (known) return { paperId: String(known['id']) }
    const subjectId = (exam['subjectId'] as string | null) ?? null
    // No year in the file names, so the library's paper matcher leaves these two alone.
    const safe =
      String(exam['title'])
        .replace(/[\\/:*?"<>|]+/g, ' ')
        .replace(/\b(19|20)\d\d\b/g, '')
        .trim() || 'Practice exam'
    const dir = await mkdtemp(join(tmpdir(), 'atlas-exam-'))
    try {
      const paperPath = join(dir, `${safe}.pdf`)
      const solutionsPath = join(dir, `${safe} - solutions.pdf`)
      await writeFile(paperPath, await deps.printRoute(`/print/exam/${examId}?variant=paper`))
      await writeFile(
        solutionsPath,
        await deps.printRoute(`/print/exam/${examId}?variant=solutions`),
      )
      const [paperSource] = await importPaths(db(), filesDir(), {
        subjectId,
        paths: [paperPath],
        kind: 'exam',
      })
      const [solutionsSource] = await importPaths(db(), filesDir(), {
        subjectId,
        paths: [solutionsPath],
        kind: 'solutions',
      })
      if (!paperSource)
        throw new AtlasError('internal', 'The paper could not be added to the library.')
      const minutes = Number(config['minutes'] ?? 0) || null
      const paper = db().insert('papers', {
        subjectId,
        title: String(exam['title']).slice(0, 200),
        grp: 'mine',
        sitting: 'other',
        paperSourceId: String(paperSource['id']),
        solutionsSourceId: solutionsSource ? String(solutionsSource['id']) : null,
        minutes,
        readingMinutes: 15,
      })
      db().update('exams_generated', examId, { config: { ...config, paperId: paper['id'] } })
      emit.libraryChanged(null)
      return { paperId: String(paper['id']) }
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
}

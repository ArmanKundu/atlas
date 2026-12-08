import { z } from 'zod'
import { BuddyInvokeSchema } from './buddy'
import {
  CourseTopicsSchema,
  OfficialLibrarySchema,
  OfficialOverviewSchema,
  QuestionBankSchema,
} from './vcaa'
import { LESSON_LOOK_IDS } from './lesson-looks'
import { UpdateStatusSchema } from './update'
import { ScanSessionSchema } from './scanner'
import {
  BoardCampaignInputSchema,
  BoardCampaignSchema,
  BoardExamSchema,
  BoardJobSchema,
  BoardStatusSchema,
} from './board'
import { CompanionStatusSchema } from './companion'
import { FolderLinkStatusSchema } from './folder-links'
import {
  AccessEntrySchema,
  CapacitySchema,
  CommunityStatusSchema,
  FeedbackInputSchema,
  FeedbackSchema,
  INVITE_ROLES,
  JoinResultSchema,
  NotificationSchema,
  PickedFileSchema,
  ProfileInputSchema,
  ProfileSchema,
  PublishSchema,
  RemixResultSchema,
  SharedCardSchema,
  SharedItemSchema,
  SharedListSchema,
  SharedQuerySchema,
  SharedUpdateSchema,
  SpaceInputSchema,
  SpacePeopleSchema,
  SpaceSchema,
} from './community'
import type { IpcEvent } from './ipc-channels'
import {
  AgentInfoSchema,
  LocalModelInfoSchema,
  AiConfigSchema,
  BackupInfoSchema,
  ChatAttachmentSchema,
  ChatMessageSchema,
  ENTITY_NAMES,
  PageTextSchema,
  ProfileMetaPatchSchema,
  ProfileMetaSchema,
  ProfileSummarySchema,
  ProviderIdSchema,
  ProviderStatusSchema,
  SearchHitSchema,
  SOURCE_KINDS,
  StatsSchema,
} from './models'

export type { IpcEvent } from './ipc-channels'
export { IPC_EVENTS } from './ipc-channels'

/* ---------- Shared value schemas ---------- */

export const ThemeSchema = z.enum(['system', 'light', 'dark'])
export type Theme = z.infer<typeof ThemeSchema>

export const PlatformSchema = z.enum(['darwin', 'win32', 'linux'])
export type Platform = z.infer<typeof PlatformSchema>

export const AppInfoSchema = z.object({
  name: z.string(),
  version: z.string(),
  platform: PlatformSchema,
  arch: z.string(),
  electron: z.string(),
  chrome: z.string(),
  node: z.string(),
  isPackaged: z.boolean(),
  systemDark: z.boolean(),
})
export type AppInfo = z.infer<typeof AppInfoSchema>

/** App-level preferences: the few things needed before a profile is unlocked. */
export const PrefsSchema = z.object({
  theme: ThemeSchema.default('system'),
  sidebarCollapsed: z.boolean().default(false),
  lastProfileId: z.string().nullable().default(null),
  /** Atlas downloads its small on-device AI once, on first run. Off once done or declined. */
  localAiAuto: z.boolean().default(true),
  /** The screen helper in the menu bar, with its global shortcuts. */
  buddyEnabled: z.boolean().default(true),
  /** Start Atlas (in the menu bar) when the computer starts. */
  openAtLogin: z.boolean().default(false),
})
export type Prefs = z.infer<typeof PrefsSchema>

export const PrefsPatchSchema = z
  .object({
    theme: ThemeSchema,
    sidebarCollapsed: z.boolean(),
    lastProfileId: z.string().nullable(),
    localAiAuto: z.boolean(),
    buddyEnabled: z.boolean(),
    openAtLogin: z.boolean(),
  })
  .partial()
  .strict()
export type PrefsPatch = z.infer<typeof PrefsPatchSchema>

export const RendererErrorSchema = z.object({
  scope: z.string().max(120),
  message: z.string().max(2000),
  stack: z.string().max(8000).optional(),
})

export const CalendarStatusSchema = z.object({
  connected: z.boolean(),
  lastSyncedAt: z.number().nullable(),
  events: z.number(),
  error: z.string().nullable(),
})
export type CalendarStatus = z.infer<typeof CalendarStatusSchema>

export const CompassStatusSchema = z.object({
  baseUrl: z.string().nullable(),
  connected: z.boolean(),
  lastSyncedAt: z.number().nullable(),
  error: z.string().nullable(),
  /** Which kinds of Compass data the map has found: calendar, tasks, lessons, resources, news, results. */
  mapped: z.array(z.string()),
  requests: z.number(),
  /** The Compass window is open. */
  mapping: z.boolean(),
})
export type CompassStatus = z.infer<typeof CompassStatusSchema>

const CompassFileSchema = z.object({ name: z.string(), at: z.string().nullable() })
export const CompassTaskSchema = z.object({
  id: z.number(),
  name: z.string(),
  subject: z.string(),
  className: z.string(),
  category: z.string(),
  categoryColour: z.string().nullable(),
  due: z.string().nullable(),
  submitted: z.string().nullable(),
  status: z.enum(['pending', 'overdue', 'on-time', 'late', 'unknown']),
  description: z.string(),
  grades: z.array(
    z.object({
      label: z.string(),
      value: z.string(),
      primary: z.boolean(),
      outOf: z.number().nullable(),
      percent: z.number().nullable(),
    }),
  ),
  comments: z.array(z.string()),
  teacherFiles: z.array(CompassFileSchema),
  submissions: z.array(CompassFileSchema),
  attachments: z.array(z.string()),
  percent: z.number().nullable(),
  headline: z.string().nullable(),
  hasResults: z.boolean(),
})

const MusicTrackSchema = z.object({
  app: z.enum(['spotify', 'music']),
  title: z.string(),
  artist: z.string(),
  album: z.string(),
  /** Seconds. */
  duration: z.number(),
  /** Seconds into the song when it was read. */
  position: z.number(),
  playing: z.boolean(),
})

/** What the player apps report. `denied`: macOS refused Atlas permission to ask them. */
const MusicStateSchema = z.object({
  supported: z.boolean(),
  denied: z.boolean(),
  /** A short reason the read failed, for showing on screen; null when it worked. */
  error: z.string().nullable(),
  players: z.array(
    z.object({
      app: z.enum(['spotify', 'music']),
      running: z.boolean(),
      state: z.enum(['playing', 'paused', 'stopped']),
    }),
  ),
  track: MusicTrackSchema.nullable(),
})
export type MusicState = z.infer<typeof MusicStateSchema>
export type MusicTrack = z.infer<typeof MusicTrackSchema>

const id = z.string().min(1).max(64)
const entity = z.enum(ENTITY_NAMES)
const row = z.record(z.string(), z.unknown())
const none = z.void()

/* ---------- Contract ---------- */

interface ChannelSpec {
  request: z.ZodType
  response: z.ZodType
}

/**
 * Every renderer → main call. The main process validates both directions against these schemas,
 * so a channel cannot exist without one.
 */
export const ipcContract = {
  'app:info': { request: none, response: AppInfoSchema },
  'prefs:get': { request: none, response: PrefsSchema },
  'prefs:set': { request: PrefsPatchSchema, response: PrefsSchema },
  'shell:openExternal': { request: z.object({ url: z.url() }), response: none },
  /** Opens an https page in its own sandboxed Atlas window (Google Drive, shared links). */
  'shell:openWeb': { request: z.object({ url: z.url() }), response: none },
  /**
   * "Pick from Google Drive" (D-091): opens Google Drive in the user's browser and, until
   * `drive:stop`, moves PDFs and zips that land in Downloads into a temp folder for the Add dialog.
   */
  'drive:open': { request: none, response: none },
  /** Files downloaded since the last call (zips unpacked), still downloading, and failures. */
  'drive:take': {
    request: none,
    response: z.object({
      paths: z.array(z.string()),
      pending: z.number(),
      failed: z.array(z.string()),
    }),
  },
  /** Unpacks zips dropped or picked in the Add dialog; the files inside, and zips that failed. */
  'drive:unzip': {
    request: z.object({ paths: z.array(z.string().min(1).max(4000)).max(50) }),
    response: z.object({ paths: z.array(z.string()), failed: z.array(z.string()) }),
  },
  /** Stops waiting: `added` deletes the temp copies, otherwise the downloads go back to Downloads. */
  'drive:stop': { request: z.object({ added: z.boolean() }), response: none },
  'log:rendererError': { request: RendererErrorSchema, response: none },

  // Updates from GitHub releases
  'update:status': { request: none, response: UpdateStatusSchema },
  'update:check': { request: none, response: UpdateStatusSchema },
  'update:install': { request: none, response: UpdateStatusSchema },
  /** Copies Atlas into Applications and reopens it there, so updates can install. */
  'update:moveToApplications': { request: none, response: z.boolean() },
  // Shared library (Supabase)
  'shared:status': { request: none, response: CommunityStatusSchema },
  'shared:signIn': {
    request: z.object({
      email: z.email().max(200),
      password: z.string().min(8).max(200),
      create: z.boolean(),
    }),
    response: CommunityStatusSchema,
  },
  'shared:setPassword': {
    request: z.object({ password: z.string().min(8).max(200) }),
    response: none,
  },
  'shared:signOut': { request: none, response: CommunityStatusSchema },
  'shared:usernameFree': {
    request: z.object({ username: z.string().max(40) }),
    response: z.boolean(),
  },
  'shared:saveProfile': { request: ProfileInputSchema, response: CommunityStatusSchema },
  'shared:spaces': { request: none, response: z.array(SpaceSchema) },
  'shared:createSpace': { request: SpaceInputSchema, response: SpaceSchema },
  'shared:updateSpace': { request: SpaceInputSchema.extend({ id }), response: none },
  'shared:deleteSpace': { request: z.object({ id }), response: none },
  'shared:regenerateCode': { request: z.object({ spaceId: id }), response: z.string() },
  'shared:joinByCode': {
    request: z.object({ code: z.string().min(4).max(20) }),
    response: JoinResultSchema,
  },
  'shared:people': { request: z.object({ spaceId: id }), response: SpacePeopleSchema },
  'shared:searchUsers': {
    request: z.object({ q: z.string().max(200) }),
    response: z.array(ProfileSchema),
  },
  'shared:invite': {
    request: z.object({ spaceId: id, userId: id, role: z.enum(INVITE_ROLES) }),
    response: none,
  },
  'shared:setRole': {
    request: z.object({ spaceId: id, userId: id, role: z.enum(INVITE_ROLES) }),
    response: none,
  },
  'shared:removeMember': { request: z.object({ spaceId: id, userId: id }), response: none },
  'shared:leave': { request: z.object({ spaceId: id }), response: none },
  'shared:inbox': { request: none, response: z.array(NotificationSchema) },
  'shared:markRead': { request: none, response: none },
  'shared:respondInvite': { request: z.object({ id, accept: z.boolean() }), response: none },
  'shared:decideRequest': {
    request: z.object({ id, approve: z.boolean(), role: z.enum(INVITE_ROLES) }),
    response: none,
  },
  'shared:list': { request: SharedQuerySchema, response: SharedListSchema },
  'shared:get': { request: z.object({ id }), response: SharedItemSchema },
  'shared:pickFile': { request: none, response: PickedFileSchema.nullable() },
  'shared:describeFile': {
    request: z.object({ path: z.string().max(4000) }),
    response: PickedFileSchema,
  },
  'shared:publish': { request: PublishSchema, response: SharedCardSchema },
  'shared:update': { request: SharedUpdateSchema, response: none },
  'shared:remove': { request: z.object({ id }), response: none },
  'shared:react': {
    request: z.object({ id, value: z.union([z.literal(-1), z.literal(0), z.literal(1)]) }),
    response: none,
  },
  'shared:remix': { request: z.object({ id }), response: RemixResultSchema },
  'shared:capacity': { request: none, response: CapacitySchema },
  'vcaa:list': {
    request: z.object({ subjectKey: z.string().max(40) }),
    response: OfficialLibrarySchema,
  },
  'vcaa:import': {
    request: z.object({ subjectId: id, ids: z.array(z.string().uuid()).min(1).max(120) }),
    response: z.object({ count: z.number() }),
  },
  'vcaa:open': { request: z.object({ id: z.string().uuid() }), response: none },
  'vcaa:overview': { request: none, response: OfficialOverviewSchema },
  'vcaa:autoAdd': { request: none, response: z.object({ count: z.number() }) },
  'vcaa:topics': {
    request: z.object({ subjectKey: z.string().max(40) }),
    response: CourseTopicsSchema,
  },
  'vcaa:questions': {
    request: z.object({ subjectKey: z.string().max(40) }),
    response: QuestionBankSchema,
  },
  'vcaa:fillAi': {
    request: z.object({
      id: z.string().uuid(),
      field: z.enum(['options_md', 'model_md']),
      text: z.string().min(1).max(20_000),
    }),
    response: z.object({ saved: z.boolean() }),
  },
  'vcaa:addTopics': {
    request: z.object({ subjectId: id }),
    response: z.object({ added: z.number(), state: CourseTopicsSchema.shape.state }),
  },
  'shared:recheckAccess': { request: none, response: CommunityStatusSchema },
  // Tasks board (D-092): friends run VCAA transcription on their own Claude plan
  'board:overview': { request: none, response: z.array(BoardCampaignSchema) },
  'board:exams': {
    request: z.object({ campaignId: z.string().uuid() }),
    response: z.array(BoardExamSchema),
  },
  'board:status': { request: none, response: BoardStatusSchema },
  'board:start': {
    request: z.object({ jobs: z.array(BoardJobSchema).min(1).max(200) }),
    response: none,
  },
  'board:resume': { request: none, response: none },
  'board:stop': { request: z.object({ keep: z.boolean() }), response: none },
  'board:campaignSave': { request: BoardCampaignInputSchema, response: none },
  'board:campaignDelete': { request: z.object({ id: z.string().uuid() }), response: none },
  'admin:access': { request: none, response: z.array(AccessEntrySchema) },
  'admin:setAccess': {
    request: z.object({ userId: id, status: z.enum(['approved', 'waitlisted', 'removed']) }),
    response: none,
  },
  'admin:setPassword': {
    request: z.object({ userId: id, password: z.string().min(8).max(200) }),
    response: none,
  },
  'admin:deleteAccount': { request: z.object({ userId: id }), response: none },
  'admin:setCapacity': {
    request: z.object({ capacity: z.number().int().min(1).max(1000) }),
    response: none,
  },
  'admin:setFeatures': {
    request: z.object({ userId: id, features: z.record(z.string(), z.boolean()) }),
    response: none,
  },
  'admin:feedback': { request: none, response: z.array(FeedbackSchema) },
  'admin:attachment': { request: z.object({ id }), response: z.instanceof(Uint8Array) },
  'admin:setFeedback': {
    request: z.object({ id, status: z.enum(['new', 'seen', 'done']) }),
    response: none,
  },

  // Scan with a phone over the home network
  'scanner:start': { request: z.object({ subjectId: id.nullable() }), response: ScanSessionSchema },
  'scanner:stop': { request: none, response: none },
  'companion:status': { request: none, response: CompanionStatusSchema },
  'companion:start': { request: none, response: CompanionStatusSchema },
  'companion:stop': { request: none, response: CompanionStatusSchema },
  'companion:forget': { request: none, response: CompanionStatusSchema },

  // Atlas built-in model
  'localai:list': { request: none, response: z.array(LocalModelInfoSchema) },
  'localai:download': { request: z.object({ id }), response: none },
  'localai:cancel': { request: z.object({ id }), response: none },
  'localai:remove': { request: z.object({ id }), response: none },

  // Whiteboard narration (Kokoro, runs on this computer)
  'voice:status': {
    request: none,
    response: z.enum(['missing', 'downloading', 'ready', 'error']),
  },
  'voice:prepare': {
    request: none,
    response: z.enum(['missing', 'downloading', 'ready', 'error']),
  },
  'voice:speak': {
    request: z.object({
      text: z.string().max(2000),
      voice: z.string().max(40).default('af_heart'),
      speed: z.number().min(0.5).max(2).default(1),
      /** The lesson the line belongs to; the newest lesson's lines are spoken first. */
      group: z.string().max(80).optional(),
    }),
    response: z.object({ wav: z.instanceof(Uint8Array), seconds: z.number() }),
  },

  'hearing:status': {
    request: none,
    response: z.enum(['missing', 'downloading', 'ready', 'error']),
  },
  'hearing:prepare': {
    request: none,
    response: z.enum(['missing', 'downloading', 'ready', 'error']),
  },
  /** 16 kHz mono samples, as 32-bit floats. */
  'hearing:transcribe': {
    request: z.object({ pcm: z.instanceof(Float32Array) }),
    response: z.object({ text: z.string() }),
  },

  'files:saveBytes': {
    request: z.object({ bytes: z.instanceof(Uint8Array), name: z.string().max(120) }),
    response: z.boolean(),
  },
  'files:stashBytes': {
    request: z.object({ bytes: z.instanceof(Uint8Array), name: z.string().max(120) }),
    response: z.string(),
  },

  // Bug reports and feature requests
  'feedback:capture': {
    request: none,
    response: z.object({ path: z.string(), dataUrl: z.string() }),
  },
  'feedback:saveRecording': {
    request: z.object({ bytes: z.instanceof(Uint8Array), mime: z.string().max(60) }),
    response: z.object({ path: z.string() }),
  },
  'feedback:copyImage': { request: z.object({ path: z.string().max(1000) }), response: none },
  'feedback:saveAs': { request: z.object({ path: z.string().max(1000) }), response: z.boolean() },
  'feedback:send': { request: FeedbackInputSchema, response: none },
  'update:revealBackup': { request: z.object({ path: z.string().max(1000) }), response: none },

  // Profiles and backups
  'profile:list': { request: none, response: z.array(ProfileSummarySchema) },
  'profile:create': {
    request: z.object({
      name: z.string().min(1).max(80),
      password: z.string().max(200).optional(),
    }),
    response: ProfileSummarySchema,
  },
  'profile:unlock': {
    request: z.object({ id, password: z.string().max(200).optional() }),
    response: ProfileSummarySchema,
  },
  'profile:lock': { request: none, response: none },
  'profile:meta': { request: none, response: ProfileMetaSchema.nullable() },
  'profile:updateMeta': { request: ProfileMetaPatchSchema, response: ProfileMetaSchema },
  'profile:exportAll': { request: none, response: z.object({ path: z.string() }).nullable() },
  'backup:list': { request: none, response: z.array(BackupInfoSchema) },
  'backup:create': { request: none, response: z.array(BackupInfoSchema) },
  'backup:restore': { request: z.object({ file: z.string().max(200) }), response: none },

  // Generic, schema-checked data access
  'db:list': {
    request: z.object({
      entity,
      where: row.optional(),
      orderBy: z.string().max(40).optional(),
      desc: z.boolean().optional(),
      limit: z.number().int().min(1).max(5000).optional(),
    }),
    response: z.array(row),
  },
  'db:get': { request: z.object({ entity, id }), response: row.nullable() },
  'db:create': { request: z.object({ entity, values: row }), response: row },
  'db:update': { request: z.object({ entity, id, patch: row }), response: row },
  'db:remove': { request: z.object({ entity, id }), response: none },
  'settings:get': { request: z.object({ key: z.string().max(80) }), response: z.unknown() },
  'settings:set': {
    request: z.object({ key: z.string().max(80), value: z.unknown() }),
    response: none,
  },
  'stats:summary': { request: none, response: StatsSchema },

  // Music: what Spotify / Apple Music is playing, lyrics for it, and keeping the screen on
  'music:nowPlaying': { request: none, response: MusicStateSchema },
  'music:lyrics': {
    request: z.object({
      title: z.string().min(1).max(300),
      artist: z.string().max(300),
      album: z.string().max(300),
      duration: z.number().min(0).max(36000),
    }),
    response: z.object({ synced: z.string().nullable(), plain: z.string().nullable() }),
  },
  /** One map picture (z/x/y) as a data URL, fetched here so the page needs no network access. */
  'music:mapTile': {
    request: z.object({
      z: z.number().int().min(1).max(18),
      x: z.number().int().min(0),
      y: z.number().int().min(0),
    }),
    response: z.object({ url: z.string().nullable() }),
  },
  /** Turns the edge glow around the whole screen on or off (a see-through window over everything). */
  'music:glow': {
    request: z.object({
      on: z.boolean(),
      a: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      b: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      size: z.number().min(0.4).max(2.5),
      mode: z.enum(['sync', 'idle', 'still']),
    }),
    response: none,
  },
  /** Pause, play, skip or go back in the player that is playing. */
  'music:control': {
    request: z.object({
      app: z.enum(['spotify', 'music']),
      action: z.enum(['toggle', 'next', 'previous']),
    }),
    response: none,
  },
  /** Opens the search page in the Spotify app. Atlas itself never searches or plays. */
  'music:search': {
    request: z.object({ query: z.string().trim().min(1).max(200) }),
    response: none,
  },
  /** The YouTube id of the music video for a song, found by a plain search; null if none. */
  'music:video': {
    request: z.object({ title: z.string().max(300), artist: z.string().max(300) }),
    response: z.object({ id: z.string().nullable() }),
  },
  'music:keepAwake': { request: z.object({ on: z.boolean() }), response: none },

  // Library
  'library:pickAndImport': {
    request: z.object({ subjectId: id.nullable(), kind: z.enum(SOURCE_KINDS).optional() }),
    response: z.array(row),
  },
  'library:importPaths': {
    request: z.object({
      subjectId: id.nullable(),
      paths: z.array(z.string().max(4000)).min(1).max(500),
      kind: z.enum(SOURCE_KINDS).optional(),
    }),
    response: z.array(row),
  },
  'library:fileBytes': { request: z.object({ sourceId: id }), response: z.instanceof(Uint8Array) },
  'library:savePages': {
    request: z.object({ sourceId: id, pages: z.array(PageTextSchema).max(5000) }),
    response: none,
  },
  'library:setStatus': {
    request: z.object({
      sourceId: id,
      status: z.enum(['queued', 'extracting', 'ready', 'error']),
      error: z.string().max(500).optional(),
    }),
    response: none,
  },
  'library:pages': { request: z.object({ sourceId: id }), response: z.array(PageTextSchema) },
  'library:remove': { request: z.object({ sourceId: id }), response: none },

  // Linked folders (e.g. a Google Drive for desktop folder shared with friends)
  'folders:list': { request: none, response: z.array(FolderLinkStatusSchema) },
  /** Opens a folder picker, starting in Google Drive if Drive for desktop is installed. */
  'folders:pick': {
    request: none,
    response: z.object({ path: z.string().nullable(), driveFound: z.boolean() }),
  },
  'folders:link': {
    request: z.object({ path: z.string().min(1).max(4000), subjectId: id.nullable() }),
    response: FolderLinkStatusSchema,
  },
  'folders:unlink': { request: z.object({ id }), response: none },
  'folders:setSubject': { request: z.object({ id, subjectId: id.nullable() }), response: none },
  'folders:sync': { request: z.object({ id }), response: none },
  'folders:download': {
    request: z.object({ id }),
    response: z.object({ downloaded: z.number(), failed: z.number() }),
  },
  /**
   * Copies library files into a sorted folder tree beside a linked folder (D-088): the Contour
   * booklets as Unit › Week › Class notes/Workshops › Blank/Annotated. Files already there with
   * the same size are skipped; the linked folder itself is never touched.
   */
  'contour:mirror': {
    request: z.object({
      linkId: id,
      items: z
        .array(
          z.object({
            sourceId: id,
            folder: z.string().max(400),
            name: z.string().min(1).max(200),
          }),
        )
        .max(2000),
    }),
    response: z.object({ root: z.string(), copied: z.number(), removed: z.number() }),
  },
  /** Writes a file into a linked folder; returns where it went. */
  'folders:saveInto': {
    request: z.object({
      linkId: id,
      name: z.string().min(1).max(160),
      bytes: z.instanceof(Uint8Array),
    }),
    response: z.object({ path: z.string() }),
  },
  'search:query': {
    request: z.object({
      query: z.string().max(300),
      subjectId: id.nullable().optional(),
      limit: z.number().int().min(1).max(100).optional(),
    }),
    response: z.array(SearchHitSchema),
  },

  // AI
  'ai:status': { request: none, response: z.array(ProviderStatusSchema) },
  'ai:agents': { request: none, response: z.array(AgentInfoSchema) },
  'ai:config': { request: none, response: AiConfigSchema },
  'ai:setConfig': { request: AiConfigSchema.partial(), response: AiConfigSchema },
  'ai:setKey': {
    request: z.object({ provider: ProviderIdSchema, key: z.string().min(8).max(400) }),
    response: none,
  },
  'ai:clearKey': { request: z.object({ provider: ProviderIdSchema }), response: none },
  'ai:models': { request: z.object({ provider: ProviderIdSchema }), response: z.array(z.string()) },
  'ai:test': {
    request: z.object({ provider: ProviderIdSchema }),
    response: z.object({ ok: z.boolean(), message: z.string() }),
  },
  'ai:login': { request: z.object({ provider: ProviderIdSchema }), response: none },
  'ai:messages': { request: z.object({ chatId: id }), response: z.array(ChatMessageSchema) },
  /** Copies a file the student attached to a chat into their profile (a path, or pasted bytes). */
  'ai:attach': {
    request: z.object({
      path: z.string().max(4000).nullable().default(null),
      bytes: z.instanceof(Uint8Array).nullable().default(null),
      name: z.string().min(1).max(300),
    }),
    response: ChatAttachmentSchema,
  },
  'ai:send': {
    request: z.object({
      chatId: id,
      content: z.string().max(100_000),
      attachments: z.array(ChatAttachmentSchema).max(8).default([]),
    }),
    response: z.object({ user: ChatMessageSchema, assistant: ChatMessageSchema }),
  },
  'ai:cancel': { request: z.object({ chatId: id }), response: none },
  'explainer:generate': {
    request: z.object({
      requestId: z.string().min(4).max(80),
      prompt: z.string().max(20_000),
      subjectId: id.nullable().default(null),
      subject: z.string().max(120).nullable().default(null),
      level: z.string().max(80).nullable().default(null),
      style: z.enum(['clear', 'fun']).default('clear'),
      exam: z.boolean().default(false),
      /** What the admin allows this person: 3D models, and the tutor's quick checks. */
      walkthrough: z.boolean().default(false),
      /** How the lesson looks: live tutor, graphs, 3D, cartoon or exam walkthrough. */
      look: z.enum(LESSON_LOOK_IDS).default('auto'),
      models3d: z.boolean().default(true),
      checks: z.boolean().default(true),
      /** Files on disk: uploads, pasted screenshots. */
      files: z.array(z.string().max(2000)).max(10).default([]),
      /** How many of the student's question pages are on the board for the tutor to mark up. */
      sheetPages: z.number().int().min(0).max(8).default(0),
      /** The screen helper: the attached screenshot is the student's screen, marked up live. */
      screen: z.boolean().default(false),
      /** The screen helper's Quick setting: short and fast rather than in depth. */
      quick: z.boolean().default(false),
      /** Library files and questions to explain. */
      sourceIds: z.array(id).max(8).default([]),
      questionIds: z.array(id).max(8).default([]),
      /** A question about a lesson already made: its JSON and the scene the student paused on. */
      followUp: z
        .object({ lesson: z.string().max(200_000), scene: z.number().int().min(0) })
        .nullable()
        .default(null),
    }),
    response: none,
  },
  'explainer:exportVideo': {
    request: z.object({ lessonId: id, title: z.string().max(300) }),
    response: z.object({ saved: z.boolean() }),
  },
  'explainer:cancelExport': { request: none, response: none },
  // Used by the hidden window that draws and encodes a video.
  'explainer:captureFrame': { request: none, response: z.instanceof(Uint8Array) },
  'explainer:videoProgress': {
    request: z.object({ done: z.number().int().min(0), total: z.number().int().min(1) }),
    response: none,
  },
  'explainer:videoReady': {
    request: z.object({ bytes: z.instanceof(Uint8Array) }),
    response: none,
  },
  'explainer:videoFailed': { request: z.object({ message: z.string().max(500) }), response: none },
  /** A picture of the lesson for its card, as a data URL (drawn once, then kept). */
  'explainer:thumbnail': {
    request: z.object({ lesson: z.string().max(400_000) }),
    response: z.object({ url: z.string() }),
  },
  // Used by the hidden window that draws a lesson's picture.
  'explainer:thumbLesson': { request: none, response: z.string() },
  'explainer:thumbDrawn': { request: none, response: none },
  'explainer:cancel': { request: z.object({ requestId: z.string().max(80) }), response: none },
  'ai:complete': {
    request: z.object({
      task: z.enum([
        'flashcards',
        'summary',
        'exam',
        'exam_outline',
        'plan',
        'quiz',
        'topics',
        'title',
        'explain_options',
        'model_answer',
        'sample',
        'mark',
        'booklet',
        'feynman',
        'essay',
        'scan_mistakes',
        'typeset',
        'library_answer',
        'digest',
        'mark_paper',
        'transcribe_answers',
        'feedback_summary',
        'logbook_entry',
        'logbook_live',
        'logbook_brain',
        'capture_sort',
        'capture_clean',
      ]),
      prompt: z.string().min(1).max(400_000),
      subjectId: id.nullable().optional(),
      /** Scans or photos the model should look at (paths from files:stashBytes). */
      files: z.array(z.string().max(2000)).max(12).optional(),
    }),
    response: z.object({ text: z.string(), provider: z.string(), model: z.string().nullable() }),
  },

  // School calendar (iCal subscription link, read-only)
  'calendar:status': { request: none, response: CalendarStatusSchema },
  'calendar:connect': {
    request: z.object({ url: z.string().min(8).max(2000) }),
    response: CalendarStatusSchema,
  },
  'calendar:sync': { request: none, response: CalendarStatusSchema },
  'calendar:disconnect': { request: none, response: CalendarStatusSchema },

  // Compass (the student signs in themselves; read-only sync)
  'compass:status': { request: none, response: CompassStatusSchema },
  'compass:connect': {
    request: z.object({ baseUrl: z.string().min(4).max(300) }),
    response: CompassStatusSchema,
  },
  'compass:sync': { request: none, response: CompassStatusSchema },
  'compass:disconnect': { request: none, response: CompassStatusSchema },
  'compass:lessons': {
    request: none,
    response: z.object({
      at: z.number().nullable(),
      planStatus: z.enum(['ok', 'needs-sample', 'none']),
      lessons: z.array(
        z.object({
          id: z.string(),
          activityId: z.string(),
          className: z.string(),
          subject: z.string(),
          start: z.string(),
          end: z.string().nullable(),
          room: z.string(),
          teacher: z.string(),
          plan: z
            .object({
              fileAssetId: z.string(),
              wikiNodeId: z.number().nullable(),
              name: z.string(),
            })
            .nullable(),
          planText: z.string().nullable(),
        }),
      ),
    }),
  },
  'compass:tasks': {
    request: none,
    response: z.object({ at: z.number().nullable(), tasks: z.array(CompassTaskSchema) }),
  },

  // Screen helper (menu bar buddy)
  'buddy:hide': { request: none, response: none },
  'buddy:interactive': { request: z.object({ on: z.boolean() }), response: none },
  'buddy:focus': { request: none, response: none },
  'buddy:capture': {
    request: none,
    response: z.object({
      shot: z.instanceof(Uint8Array).nullable(),
      permission: BuddyInvokeSchema.shape.permission,
    }),
  },
  'buddy:openPermission': { request: none, response: none },
  'buddy:copy': { request: z.object({ text: z.string().max(200_000) }), response: none },
  'buddy:openMain': { request: z.object({ hash: z.string().max(400) }), response: none },
  'buddy:shortcuts': {
    request: none,
    response: z.object({ keys: z.record(z.string(), z.string()), failed: z.array(z.string()) }),
  },
  'buddy:try': { request: z.object({ mode: BuddyInvokeSchema.shape.mode }), response: none },

  // Quick capture, stickies and the timer pill: small floating windows that work over any app.
  'capture:show': { request: none, response: none },
  'capture:hide': { request: none, response: none },
  /** A floating window asks to be as big as its content. */
  'float:resize': {
    request: z.object({
      kind: z.enum(['card', 'pill']),
      width: z.number().int().min(40).max(900),
      height: z.number().int().min(24).max(900),
    }),
    response: none,
  },
  'capture:status': {
    request: none,
    response: z.object({
      shortcut: z.string(),
      registered: z.boolean(),
      openStickies: z.array(z.string()),
      pill: z.boolean(),
    }),
  },
  'capture:setShortcut': {
    request: z.object({ accelerator: z.string().min(1).max(60) }),
    response: z.object({ registered: z.boolean() }),
  },
  'capture:sticky': {
    request: z.object({ tag: z.string().min(1).max(40), open: z.boolean() }),
    response: none,
  },
  'pill:set': { request: z.object({ open: z.boolean() }), response: none },

  // Exam builder
  'exam:exportPdf': {
    request: z.object({ examId: id, variant: z.enum(['paper', 'solutions']) }),
    /** `online`: the paper and solutions went up for the cover's QR code. */
    response: z.object({ path: z.string(), online: z.boolean().default(false) }).nullable(),
  },
  /** The exam laid out as its PDF, for the page-by-page preview in the builder. */
  'exam:previewPdf': {
    request: z.object({ examId: id, variant: z.enum(['paper', 'solutions']) }),
    response: z.instanceof(Uint8Array),
  },
  /** A generated exam with this spec fingerprint already in the Shared library, if any. */
  'exam:findShared': {
    request: z.object({ fingerprint: z.string().regex(/^[0-9a-f]{16}$/) }),
    response: SharedCardSchema.nullable(),
  },
  /** Shares a generated exam to the group space (or the given one); returns the shared id. */
  'exam:share': {
    request: z.object({ examId: id, spaceId: z.string().max(64).nullable().default(null) }),
    response: z.object({ id: z.string() }),
  },
  /** Saves a shared exam into this profile's exams; returns the local exam id. */
  'exam:importShared': {
    request: z.object({ sharedId: z.string().max(64), subjectId: id.nullable() }),
    response: z.object({ examId: z.string() }),
  },
  /**
   * Turns a generated exam into a paper in the library (the paper and its solutions as PDFs), so
   * it opens in the paper workspace with sit mode, marking and every AI helper.
   */
  /** Saves a marked paper's feedback sheet (kept in settings under feedback.sheet.<id>) as a PDF. */
  'feedback:pdf': {
    request: z.object({
      id: z
        .string()
        .min(1)
        .max(40)
        .regex(/^[\w-]+$/),
      name: z.string().max(160),
    }),
    response: z.string().nullable(),
  },
  /** Prints logbook pages to a PDF: opened to print or AirDrop, saved, or kept for sharing. */
  'logbook:pdf': {
    request: z.object({
      subject: z.string().max(20),
      pages: z.array(z.number().int().min(1).max(5000)).max(5000),
      cover: z.boolean(),
      mode: z.enum(['open', 'save', 'share']),
    }),
    response: z.string().nullable(),
  },
  /** Pictures from the logbook artwork folder, by file name, as data URLs (missing ones left out). */
  'logbook:art': {
    request: z.object({ names: z.array(z.string().max(80)).max(200) }),
    response: z.record(z.string(), z.string()),
  },
  'logbook:artFolder': { request: none, response: z.string().nullable() },
  'logbook:pickArt': {
    request: z.object({ clear: z.boolean().optional() }),
    response: z.string().nullable(),
  },
  'exam:toPaper': {
    request: z.object({ examId: id }),
    response: z.object({ paperId: z.string() }),
  },
} as const satisfies Record<string, ChannelSpec>

export type IpcChannel = keyof typeof ipcContract

/** Every main → renderer push event. */
export const ipcEvents = {
  'prefs:changed': PrefsSchema,
  'theme:systemChanged': z.object({ dark: z.boolean() }),
  'profile:changed': z.object({ activeId: z.string().nullable() }),
  'ai:delta': z.object({ chatId: z.string(), messageId: z.string(), text: z.string() }),
  'ai:finished': z.object({ chatId: z.string(), message: ChatMessageSchema }),
  'explainer:delta': z.object({ requestId: z.string(), text: z.string() }),
  'explainer:exportProgress': z.object({
    lessonId: z.string(),
    done: z.number(),
    total: z.number(),
  }),
  'explainer:done': z.object({
    requestId: z.string(),
    text: z.string(),
    provider: z.string().nullable(),
    error: z.string().nullable(),
    /** Tokens the whole lesson took (writing plus any fix-up), when the provider reports them. */
    tokens: z.number().nullable().optional(),
  }),
  'library:changed': z.object({ sourceId: z.string().nullable() }),
  'buddy:invoked': BuddyInvokeSchema,
  'buddy:escape': z.object({ at: z.number() }),
  /** The capture card was opened by its shortcut: clear it and focus the box. */
  'capture:shown': z.object({ at: z.number() }),
  /** Rows or settings were written: every open window refreshes what shows them (stickies, pill). */
  'data:changed': z.object({ keys: z.array(z.string().max(100)).max(20) }),
  'folders:changed': z.object({ at: z.number() }),
  'calendar:changed': z.object({ at: z.number() }),
  'compass:changed': z.object({ at: z.number() }),
  'update:changed': UpdateStatusSchema,
  'scanner:received': z.object({ id: z.string(), title: z.string(), pages: z.number() }),
  /** Pages that reached this computer but are not saved yet. */
  'scanner:progress': z.object({ pages: z.number() }),
  /** A shared item changed in the background (e.g. its AI summary arrived). */
  'shared:changed': z.object({ id: z.string() }),
  'models:progress': z.object({
    id: z.string(),
    state: z.enum(['missing', 'downloading', 'ready', 'error']),
    loaded: z.number(),
    total: z.number(),
  }),
} as const satisfies Record<IpcEvent, z.ZodType>

export type IpcRequest<C extends IpcChannel> = z.input<(typeof ipcContract)[C]['request']>
export type IpcResponse<C extends IpcChannel> = z.output<(typeof ipcContract)[C]['response']>
export type IpcEventPayload<E extends IpcEvent> = z.output<(typeof ipcEvents)[E]>

/** Channels whose request is `void` take no argument; the rest require one. */
// eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- matching zod's `z.void()` input type
export type IpcArgs<C extends IpcChannel> = [IpcRequest<C>] extends [void]
  ? []
  : [payload: IpcRequest<C>]

/* ---------- Result envelope ---------- */

export const IPC_ERROR_CODES = [
  'bad_request',
  'bad_response',
  'forbidden',
  'not_found',
  'conflict',
  'unavailable',
  'internal',
] as const
export type IpcErrorCode = (typeof IPC_ERROR_CODES)[number]

export interface IpcError {
  code: IpcErrorCode
  /** Short, human, and safe to show: what happened and what to do next. */
  message: string
}

export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: IpcError }

/** The object the preload exposes as `window.atlas`. */
export interface AtlasBridge {
  readonly platform: Platform
  invoke<C extends IpcChannel>(channel: C, ...args: IpcArgs<C>): Promise<IpcResult<IpcResponse<C>>>
  on<E extends IpcEvent>(event: E, listener: (payload: IpcEventPayload<E>) => void): () => void
  /** The real path of a file the user dropped or picked (the sandbox hides it otherwise). */
  pathForFile(file: File): string
}

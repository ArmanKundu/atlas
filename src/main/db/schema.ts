/**
 * The profile database schema, as data. One definition drives both the first migration's DDL and
 * the repository's value conversion (booleans, JSON columns).
 *
 * Column types: `text`, `int`, `real` (nullable); a trailing `!` means NOT NULL;
 * `bool` is INTEGER NOT NULL DEFAULT 0; `json[]` / `json{}` are TEXT with that default.
 *
 * IMPORTANT: migration 1 is generated from `SCHEMA_V1`. Never edit `SCHEMA_V1` after release;
 * add a new migration in `migrations.ts` and update `TABLES` (the current shape) instead.
 */
export type ColumnType = 'text' | 'text!' | 'int' | 'int!' | 'real' | 'bool' | 'json[]' | 'json{}'

export interface TableDef {
  cols: Record<string, ColumnType>
  /** Rows are hidden with `deleted_at` instead of being removed. */
  soft?: boolean
  /** Columns indexed for full-text search (FTS5, kept in sync by triggers). */
  fts?: string[]
  indexes?: string[][]
}

export const SCHEMA_V1 = {
  subjects: {
    soft: true,
    cols: {
      name: 'text!',
      code: 'text',
      kind: 'text!',
      colour: 'text!',
      icon: 'text',
      unit_range: 'text',
      exam_dates: 'json[]',
      active: 'bool',
      sort: 'int',
    },
  },
  topics: {
    soft: true,
    indexes: [['subject_id']],
    cols: {
      subject_id: 'text!',
      parent_id: 'text',
      title: 'text!',
      code: 'text',
      kind: 'text',
      sort: 'int',
      source_id: 'text',
      not_required: 'bool',
      notes: 'text',
    },
  },
  sources: {
    soft: true,
    indexes: [['subject_id'], ['checksum']],
    cols: {
      subject_id: 'text',
      kind: 'text!',
      title: 'text!',
      year: 'int',
      publisher: 'text',
      file_path: 'text',
      file_name: 'text',
      mime: 'text',
      size: 'int',
      page_count: 'int',
      personal: 'bool',
      ingest_status: 'text!',
      ingest_error: 'text',
      checksum: 'text',
    },
  },
  pages: {
    indexes: [['source_id', 'number']],
    fts: ['text'],
    cols: { source_id: 'text!', number: 'int!', text: 'text!', image_path: 'text', ocr: 'bool' },
  },
  questions: {
    soft: true,
    indexes: [['subject_id'], ['source_id']],
    fts: ['stem_md'],
    cols: {
      subject_id: 'text!',
      source_id: 'text',
      year: 'int',
      paper: 'text',
      section: 'text',
      number: 'text',
      label: 'text',
      marks: 'real',
      stem_md: 'text!',
      parts: 'json[]',
      page_refs: 'json[]',
      topic_ids: 'json[]',
      difficulty: 'int',
      state_average: 'real',
      tags: 'json[]',
      bookmarked: 'bool',
    },
  },
  question_topics: {
    indexes: [['question_id'], ['topic_id']],
    cols: { question_id: 'text!', topic_id: 'text!', confidence: 'real' },
  },
  answers: {
    soft: true,
    indexes: [['question_id']],
    fts: ['content_md'],
    cols: {
      question_id: 'text!',
      kind: 'text!',
      content_md: 'text!',
      source_id: 'text',
      page_refs: 'json[]',
    },
  },
  attempts: {
    indexes: [['question_id']],
    cols: {
      question_id: 'text!',
      given_answer_md: 'text',
      score: 'real',
      max: 'real',
      self_marked: 'bool',
      ai_marked: 'bool',
      confidence: 'int',
      seconds: 'int',
    },
  },
  mistakes: {
    soft: true,
    cols: {
      attempt_id: 'text',
      question_id: 'text',
      subject_id: 'text',
      topic_id: 'text',
      type: 'text!',
      note: 'text',
      fix: 'text',
      status: 'text!',
      review_due: 'int',
    },
  },
  flashcards: {
    soft: true,
    indexes: [['subject_id'], ['due']],
    fts: ['front_md', 'back_md'],
    cols: {
      subject_id: 'text',
      topic_id: 'text',
      front_md: 'text!',
      back_md: 'text!',
      origin: 'text!',
      ease: 'real',
      interval: 'int',
      reps: 'int',
      lapses: 'int',
      due: 'int',
    },
  },
  notes: {
    soft: true,
    indexes: [['subject_id']],
    fts: ['title', 'body_md'],
    cols: {
      subject_id: 'text',
      topic_id: 'text',
      title: 'text!',
      body_md: 'text!',
      pinned: 'bool',
    },
  },
  study_sessions: {
    soft: true,
    indexes: [['started_at']],
    cols: {
      subject_id: 'text',
      topic_id: 'text',
      started_at: 'int!',
      ended_at: 'int',
      seconds: 'int!',
      mode: 'text!',
      source: 'text!',
      summary: 'text',
    },
  },
  assessments: {
    soft: true,
    cols: {
      subject_id: 'text',
      title: 'text!',
      kind: 'text!',
      date: 'int',
      topics: 'json[]',
      score: 'real',
      max: 'real',
      feedback_md: 'text',
      source: 'text!',
    },
  },
  exams_generated: {
    soft: true,
    cols: {
      subject_id: 'text',
      title: 'text!',
      config: 'json{}',
      body_md: 'text',
      solutions_md: 'text',
      latex: 'text',
      question_ids: 'json[]',
      provider: 'text',
    },
  },
  ai_jobs: {
    cols: {
      kind: 'text!',
      input: 'json{}',
      status: 'text!',
      progress: 'real',
      output: 'json{}',
      error: 'text',
      provider: 'text',
      tokens_hint: 'int',
      finished_at: 'int',
    },
  },
  compass_items: {
    cols: {
      type: 'text!',
      external_id: 'text',
      title: 'text',
      body: 'text',
      due_at: 'int',
      subject_id: 'text',
      raw: 'json{}',
      synced_at: 'int',
    },
  },
  packs_installed: {
    cols: {
      pack_id: 'text!',
      name: 'text!',
      version: 'text',
      author: 'text',
      installed_at: 'int',
      contents: 'json{}',
    },
  },
  calendar_events: {
    soft: true,
    indexes: [['starts_at']],
    cols: {
      source: 'text!',
      external_id: 'text',
      title: 'text!',
      location: 'text',
      starts_at: 'int!',
      ends_at: 'int!',
      all_day: 'bool',
      subject_id: 'text',
      kind: 'text!',
      notes: 'text',
      raw: 'json{}',
      done: 'bool',
    },
  },
  todos: {
    soft: true,
    cols: {
      title: 'text!',
      group_name: 'text!',
      done: 'bool',
      subject_id: 'text',
      due_at: 'int',
      sort: 'int',
    },
  },
  submissions: {
    soft: true,
    cols: {
      subject_id: 'text',
      title: 'text!',
      kind: 'text!',
      source_id: 'text',
      question_ids: 'json[]',
      status: 'text!',
      total: 'real',
      max: 'real',
      marked_by: 'text',
      feedback_md: 'text',
    },
  },
  annotations: {
    soft: true,
    indexes: [['target_type', 'target_id']],
    cols: {
      target_type: 'text!',
      target_id: 'text!',
      page: 'int',
      rect: 'json{}',
      kind: 'text!',
      color: 'text',
      path: 'json[]',
      body_md: 'text',
      marks_delta: 'real',
      author: 'text!',
      thread: 'json[]',
      resolved: 'bool',
    },
  },
  memories: {
    soft: true,
    cols: { content: 'text!', source: 'text', kind: 'text' },
  },
  briefings: {
    cols: { date: 'text!', kind: 'text!', content_md: 'text', actions: 'json[]' },
  },
  media_projects: {
    soft: true,
    cols: {
      kind: 'text!',
      title: 'text!',
      prompt: 'text',
      scene_code: 'text',
      assets: 'json[]',
      voice: 'text',
      output_path: 'text',
      status: 'text!',
    },
  },
  plugins: {
    cols: {
      plugin_id: 'text!',
      name: 'text!',
      version: 'text',
      source: 'text!',
      enabled: 'bool',
      permissions: 'json[]',
      manifest: 'json{}',
    },
  },
  chats: {
    soft: true,
    cols: {
      title: 'text!',
      subject_id: 'text',
      agent: 'text!',
      provider: 'text',
      model: 'text',
      pinned: 'bool',
    },
  },
  chat_messages: {
    indexes: [['chat_id']],
    cols: {
      chat_id: 'text!',
      role: 'text!',
      content_md: 'text!',
      provider: 'text',
      model: 'text',
      sources: 'json[]',
      status: 'text!',
      error: 'text',
    },
  },
} as const satisfies Record<string, TableDef>

/** v3: a past paper, made of a paper PDF and optionally its report, solutions and data book. */
export const PAPERS_V3: TableDef = {
  soft: true,
  indexes: [['subject_id'], ['paper_source_id']],
  cols: {
    subject_id: 'text',
    title: 'text!',
    grp: 'text!',
    year: 'int',
    sitting: 'text!',
    exam: 'text',
    paper_source_id: 'text!',
    report_source_id: 'text',
    solutions_source_id: 'text',
    aid_source_id: 'text',
    structure: 'text',
    total_marks: 'real',
    minutes: 'int',
    reading_minutes: 'int',
  },
}

/** v4: explainer lessons, made by the user's AI and played in the Explainer. */
export const LESSONS_V4: TableDef = {
  soft: true,
  indexes: [['subject_id']],
  fts: ['title', 'prompt'],
  cols: {
    subject_id: 'text',
    title: 'text!',
    prompt: 'text!',
    lesson: 'json{}',
    level: 'text',
    units: 'json[]',
    tags: 'json[]',
    attachments: 'json[]',
    provider: 'text',
    shared_id: 'text',
  },
}

/** v3 additions to questions: report boxes, multiple choice, command terms, type, report quotes. */
export const QUESTION_COLS_V3 = {
  report_regions: 'json[]',
  command_terms: 'json[]',
  qtype: 'text',
  mc: 'json{}',
  report_mistakes: 'json[]',
  sample_md: 'text',
} as const satisfies Record<string, ColumnType>

/** v5 addition to assessments: its share of the subject's final result, for the grade tracker. */
export const ASSESSMENT_COLS_V5 = { weight: 'real' } as const satisfies Record<string, ColumnType>

/** v6 addition to mistakes: how many spaced reviews in a row were answered right. */
export const MISTAKE_COLS_V6 = { review_count: 'int' } as const satisfies Record<string, ColumnType>

/** v7 addition to annotations: stroke width (or font size for text), in 1/1000ths of the page width. */
export const ANNOTATION_COLS_V7 = { width: 'real' } as const satisfies Record<string, ColumnType>

/**
 * v8 additions to sources: the linked folder a file came from (a Google Drive for desktop folder,
 * say), its full path there, its modified time when last imported, and whether it has since gone.
 */
export const SOURCE_COLS_V8 = {
  link_id: 'text',
  origin_path: 'text',
  origin_mtime: 'real',
  origin_missing: 'bool',
} as const satisfies Record<string, ColumnType>

/** v9: repeating planner events (rule, skipped dates, changed single dates) and an online link. */
export const EVENT_COLS_V9 = {
  url: 'text',
  recurrence: 'json{}',
  exdates: 'json[]',
  series_id: 'text',
  original_date: 'text',
} as const satisfies Record<string, ColumnType>

/** v9: files and images attached to a chat message. */
export const CHAT_MESSAGE_COLS_V9 = {
  attachments: 'json[]',
} as const satisfies Record<string, ColumnType>

/**
 * v10: quick capture. A rough note sorted into a card (homework, tuition, exam, other) with a
 * due date, optional subtasks, and links to the planner to-do and all-day event it created.
 */
export const CAPTURES_V10: TableDef = {
  soft: true,
  indexes: [['tag'], ['due_at']],
  fts: ['title', 'body_md'],
  cols: {
    raw_text: 'text!',
    title: 'text!',
    body_md: 'text',
    tag: 'text!',
    subject_id: 'text',
    due_at: 'int',
    all_day: 'bool',
    done: 'bool',
    done_at: 'int',
    on_planner: 'bool',
    todo_id: 'text',
    event_id: 'text',
    pinned: 'bool',
    subtasks: 'json[]',
    archived: 'bool',
    source: 'text!',
    ai: 'bool',
    sort: 'int',
  },
}

/**
 * The current shape of every table: v1 plus later migrations.
 * v2 adds `questions.regions`, the boxes drawn around a question on its source's pages.
 * v3 adds `papers` and more question fields for the paper workspace.
 * v4 adds `lessons`, the Explainer's videos.
 * v5 adds `assessments.weight`.
 * v6 adds `mistakes.review_count`.
 * v7 adds `annotations.width`.
 * v8 adds the linked-folder columns to `sources`.
 * v9 adds repeats to `calendar_events` and attachments to `chat_messages`.
 * v10 adds `captures`, the quick-capture cards.
 */
export const TABLES: Record<string, TableDef> = {
  ...SCHEMA_V1,
  sources: {
    ...SCHEMA_V1.sources,
    indexes: [...SCHEMA_V1.sources.indexes, ['link_id']],
    cols: { ...SCHEMA_V1.sources.cols, ...SOURCE_COLS_V8 },
  },
  questions: {
    ...SCHEMA_V1.questions,
    cols: { ...SCHEMA_V1.questions.cols, regions: 'json[]', ...QUESTION_COLS_V3 },
  },
  assessments: {
    ...SCHEMA_V1.assessments,
    cols: { ...SCHEMA_V1.assessments.cols, ...ASSESSMENT_COLS_V5 },
  },
  mistakes: {
    ...SCHEMA_V1.mistakes,
    cols: { ...SCHEMA_V1.mistakes.cols, ...MISTAKE_COLS_V6 },
  },
  annotations: {
    ...SCHEMA_V1.annotations,
    cols: { ...SCHEMA_V1.annotations.cols, ...ANNOTATION_COLS_V7 },
  },
  calendar_events: {
    ...SCHEMA_V1.calendar_events,
    indexes: [...SCHEMA_V1.calendar_events.indexes, ['series_id']],
    cols: { ...SCHEMA_V1.calendar_events.cols, ...EVENT_COLS_V9 },
  },
  chat_messages: {
    ...SCHEMA_V1.chat_messages,
    cols: { ...SCHEMA_V1.chat_messages.cols, ...CHAT_MESSAGE_COLS_V9 },
  },
  papers: PAPERS_V3,
  lessons: LESSONS_V4,
  captures: CAPTURES_V10,
}
export type TableName = keyof typeof SCHEMA_V1

export function columnDdl(name: string, type: ColumnType): string {
  switch (type) {
    case 'text':
      return `${name} TEXT`
    case 'text!':
      return `${name} TEXT NOT NULL`
    case 'int':
      return `${name} INTEGER`
    case 'int!':
      return `${name} INTEGER NOT NULL`
    case 'real':
      return `${name} REAL`
    case 'bool':
      return `${name} INTEGER NOT NULL DEFAULT 0`
    case 'json[]':
      return `${name} TEXT NOT NULL DEFAULT '[]'`
    case 'json{}':
      return `${name} TEXT NOT NULL DEFAULT '{}'`
  }
}

/** DDL for a set of table definitions: tables, indexes, and FTS5 tables with sync triggers. */
export function buildDdl(schema: Record<string, TableDef>): string {
  const out: string[] = []
  for (const [table, def] of Object.entries(schema)) {
    const cols = [
      'id TEXT PRIMARY KEY',
      'created_at INTEGER NOT NULL',
      'updated_at INTEGER NOT NULL',
      ...(def.soft ? ['deleted_at INTEGER'] : []),
      ...Object.entries(def.cols).map(([name, type]) => columnDdl(name, type)),
    ]
    out.push(`CREATE TABLE ${table} (${cols.join(', ')});`)
    for (const index of def.indexes ?? []) {
      out.push(`CREATE INDEX idx_${table}_${index.join('_')} ON ${table} (${index.join(', ')});`)
    }
    if (def.fts) {
      const f = def.fts.join(', ')
      const news = def.fts.map((c) => `new.${c}`).join(', ')
      const olds = def.fts.map((c) => `old.${c}`).join(', ')
      out.push(
        `CREATE VIRTUAL TABLE ${table}_fts USING fts5(${f}, content='${table}', content_rowid='rowid', tokenize='porter unicode61');`,
        `CREATE TRIGGER ${table}_fts_ai AFTER INSERT ON ${table} BEGIN INSERT INTO ${table}_fts(rowid, ${f}) VALUES (new.rowid, ${news}); END;`,
        `CREATE TRIGGER ${table}_fts_ad AFTER DELETE ON ${table} BEGIN INSERT INTO ${table}_fts(${table}_fts, rowid, ${f}) VALUES ('delete', old.rowid, ${olds}); END;`,
        `CREATE TRIGGER ${table}_fts_au AFTER UPDATE ON ${table} BEGIN INSERT INTO ${table}_fts(${table}_fts, rowid, ${f}) VALUES ('delete', old.rowid, ${olds}); INSERT INTO ${table}_fts(rowid, ${f}) VALUES (new.rowid, ${news}); END;`,
      )
    }
  }
  return out.join('\n')
}

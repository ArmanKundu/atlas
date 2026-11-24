/**
 * How an Explainer lesson looks and is directed. The student picks one from a dropdown with
 * thumbnails; each adds a short directing rule to the lesson prompt. Every look still draws live
 * on the board in time with the narration.
 */
export const LESSON_LOOKS = [
  {
    id: 'auto',
    name: 'Auto',
    blurb: 'Atlas picks what suits the question',
    rule: '',
  },
  {
    id: 'whiteboard',
    name: 'Live tutor',
    blurb: 'Handwritten on a whiteboard as it talks',
    rule: `Look: LIVE TUTOR WHITEBOARD. Use "theme": "paper". It should feel like a tutor writing on a whiteboard beside the student: mostly handwritten working and quick hand-drawn diagrams, built up line by line on one board, rarely clearing it. Talk to the student directly ("let's write that down", "see this bit here?"). No 3D models unless the idea cannot be shown flat.`,
  },
  {
    id: 'graphs',
    name: 'Graphs and diagrams',
    blurb: 'Plain graphs, shapes and arrows, Khan Academy style',
    rule: `Look: PLAIN GRAPHS AND DIAGRAMS, like a classic Khan Academy video. Use "theme": "board". Lean on graphs, labelled shapes, number lines, boxes and arrows, with colour carrying the meaning. Keep the board clean and simple; no 3D models.`,
  },
  {
    id: '3d',
    name: '3D model',
    blurb: 'A model you can turn, with camera moves',
    rule: `Look: 3D. Build the lesson around one continuous 3D model wherever the topic has a physical or spatial side (molecules, cells, solids of revolution, forces, circuits), directed like a documentary with camera shots. Keep the working on the other side of the board.`,
  },
  {
    id: 'cartoon',
    name: 'Cartoon story',
    blurb: 'A bright, story-led lesson with characters',
    rule: `Look: CARTOON STORY. Use "theme": "paper". Tell the idea as a short story with a recurring everyday character and situation (a chef following a recipe, a car rolling down a hill), drawn with friendly icons, bright colours and big simple labels, like a picture book or an animated short. The story carries the idea; the maths or science in it stays exact.`,
  },
  {
    id: 'walkthrough',
    name: 'Exam walkthrough',
    blurb: 'Part by part, where every mark is earned',
    rule: '',
  },
] as const

export type LessonLook = (typeof LESSON_LOOKS)[number]['id']

export const LESSON_LOOK_IDS = LESSON_LOOKS.map((l) => l.id) as [LessonLook, ...LessonLook[]]

export function lookRule(look: string | undefined): string {
  return LESSON_LOOKS.find((l) => l.id === look)?.rule ?? ''
}

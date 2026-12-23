export interface TranscriptSegment {
  id?: string;
  /** Start timestamp in seconds (e.g. 3.959). */
  start: number;
  /** End timestamp in seconds (e.g. 9.42). */
  end: number;
  /** Optional speaker label; empty string when unlabeled. */
  speaker?: string;
  /** Transcript passage text. */
  text: string;
}

export interface CaptionCue {
  index: number;
  start: number;
  end: number;
  text: string;
}

export interface MergeTurnsOptions {
  /** Maximum words per merged paragraph (default: 60). */
  maxWords?: number;
  /** Maximum merged turn duration in seconds (default: 30). */
  maxDurationSeconds?: number;
  /** Maximum silence gap between same-speaker segments in seconds (default: 2.5). */
  maxGapSeconds?: number;
}

export interface CaptionCueOptions {
  /** Maximum words per subtitle cue for space-delimited scripts (default: 18). */
  maxWords?: number;
  /** Maximum characters per cue for CJK scripts without spaces (default: 42). */
  maxCjkChars?: number;
  /** Target maximum cue duration in seconds (default: 6). */
  maxDurationSeconds?: number;
  /** Include speaker prefix ("Speaker: ") on the opening cue of each speaker turn (default: true). */
  includeSpeakers?: boolean;
}

export interface TxtSerializeOptions {
  includeSpeakers?: boolean;
  includeTimestamps?: boolean;
}

export interface PdfSerializeOptions {
  title?: string;
  includeSpeakers?: boolean;
}

const NO_SPACE_SCRIPT_CHAR =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Bopomofo}\u3000-\u303F\uFF00-\uFFEF]/u;

/** Joins two adjacent passages, omitting artificial spaces between CJK glyphs. */
export function joinSegmentText(leftText: string, rightText: string): string {
  const left = leftText.trimEnd();
  const right = rightText.trimStart();
  if (!left) return right;
  if (!right) return left;
  const lastChar = Array.from(left).at(-1) ?? '';
  const firstChar = Array.from(right)[0] ?? '';
  if (
    NO_SPACE_SCRIPT_CHAR.test(lastChar) &&
    NO_SPACE_SCRIPT_CHAR.test(firstChar)
  ) {
    return `${left}${right}`;
  }
  return `${left} ${right}`;
}

function estimateWordCount(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  if (NO_SPACE_SCRIPT_CHAR.test(trimmed) && !/\s/u.test(trimmed)) {
    return Math.ceil(Array.from(trimmed).length / 2);
  }
  return trimmed.split(/\s+/u).length;
}

/**
 * Merges consecutive segments spoken by the same speaker into readable turns,
 * splitting only when word count, duration, or pause gap exceeds thresholds.
 */
export function mergeSpeakerTurns(
  segments: readonly TranscriptSegment[],
  options: MergeTurnsOptions = {}
): TranscriptSegment[] {
  const maxWords = options.maxWords ?? 60;
  const maxDuration = options.maxDurationSeconds ?? 30;
  const maxGap = options.maxGapSeconds ?? 2.5;
  const merged: TranscriptSegment[] = [];

  for (const seg of segments) {
    const text = seg.text.trim();
    if (!text) continue;
    const speaker = (seg.speaker ?? '').trim();
    const prev = merged.at(-1);
    if (
      prev &&
      (prev.speaker ?? '') === speaker &&
      seg.start - prev.end <= maxGap &&
      seg.end - prev.start <= maxDuration &&
      estimateWordCount(prev.text) + estimateWordCount(text) <= maxWords
    ) {
      prev.end = Math.max(prev.end, seg.end);
      prev.text = joinSegmentText(prev.text, text);
    } else {
      merged.push({
        ...(seg.id !== undefined ? { id: seg.id } : {}),
        start: seg.start,
        end: seg.end,
        speaker,
        text,
      });
    }
  }
  return merged;
}

/**
 * Renames or swaps speaker labels across all segments in a single atomic pass,
 * preventing cascading collisions (e.g. swapping Speaker A <-> Speaker B).
 */
export function renameSpeakers(
  segments: readonly TranscriptSegment[],
  mapping: Readonly<Record<string, string>>
): TranscriptSegment[] {
  const cleanMap = new Map<string, string>();
  for (const [from, to] of Object.entries(mapping)) {
    const src = from.trim();
    if (src) cleanMap.set(src, to.trim());
  }
  if (cleanMap.size === 0) return segments.map((s) => ({ ...s }));
  return segments.map((seg) => {
    const current = (seg.speaker ?? '').trim();
    if (!current || !cleanMap.has(current)) return { ...seg };
    return { ...seg, speaker: cleanMap.get(current) ?? '' };
  });
}

function tokenizeForCaptions(text: string): { tokens: string[]; cjk: boolean } {
  const trimmed = text.trim();
  if (!trimmed) return { tokens: [], cjk: false };
  if (NO_SPACE_SCRIPT_CHAR.test(trimmed) && !/\s/u.test(trimmed)) {
    return { tokens: Array.from(trimmed), cjk: true };
  }
  return { tokens: trimmed.split(/\s+/u), cjk: false };
}

/**
 * Splits long speaker turns into short, proportionally timed subtitle cues
 * suitable for SRT and WebVTT export without fragmenting DOCX/TXT paragraphs.
 */
export function buildCaptionCues(
  segments: readonly TranscriptSegment[],
  options: CaptionCueOptions = {}
): CaptionCue[] {
  const maxWords = Math.max(1, options.maxWords ?? 18);
  const maxCjkChars = Math.max(4, options.maxCjkChars ?? 42);
  const maxDuration = Math.max(0.5, options.maxDurationSeconds ?? 6);
  const includeSpeakers = options.includeSpeakers ?? true;

  const cues: CaptionCue[] = [];
  let prevSpeaker = '';

  for (const seg of segments) {
    const rawText = seg.text.trim();
    if (!rawText) continue;
    const speaker = (seg.speaker ?? '').trim();
    const showSpeaker = includeSpeakers && Boolean(speaker) && speaker !== prevSpeaker;
    if (speaker) prevSpeaker = speaker;

    const { tokens, cjk } = tokenizeForCaptions(rawText);
    if (tokens.length === 0) continue;

    const maxUnitsPerCue = cjk ? maxCjkChars : maxWords;
    const segDuration = Math.max(0.05, seg.end - seg.start);
    const chunksByCount = Math.ceil(tokens.length / maxUnitsPerCue);
    const chunksByTime = Math.ceil(segDuration / maxDuration);
    const chunkCount = Math.max(1, chunksByCount, chunksByTime);
    const chunkSize = Math.ceil(tokens.length / chunkCount);

    const groups: string[] = [];
    for (let i = 0; i < tokens.length; i += chunkSize) {
      const slice = tokens.slice(i, i + chunkSize);
      groups.push(cjk ? slice.join('') : slice.join(' '));
    }

    const totalChars = groups.reduce((acc, g) => acc + g.length, 0) || 1;
    let cursor = seg.start;

    groups.forEach((groupText, idx) => {
      const isLast = idx === groups.length - 1;
      const share = (groupText.length / totalChars) * segDuration;
      const cueEnd = isLast ? seg.end : Math.min(seg.end, cursor + share);
      const prefix = idx === 0 && showSpeaker ? `${speaker}: ` : '';
      cues.push({
        index: cues.length + 1,
        start: roundMillis(cursor),
        end: roundMillis(Math.max(cursor + 0.001, cueEnd)),
        text: `${prefix}${groupText}`,
      });
      cursor = cueEnd;
    });
  }

  return cues;
}

function roundMillis(seconds: number): number {
  return Math.round(Math.max(0, seconds) * 1000) / 1000;
}

export function formatTimestamp(seconds: number, separator: ',' | '.'): string {
  const totalMs = Math.max(0, Math.round(seconds * 1000));
  const hours = Math.floor(totalMs / 3_600_000);
  const minutes = Math.floor((totalMs % 3_600_000) / 60_000);
  const secs = Math.floor((totalMs % 60_000) / 1000);
  const ms = totalMs % 1000;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(
    2,
    '0'
  )}:${String(secs).padStart(2, '0')}${separator}${String(ms).padStart(3, '0')}`;
}

export function parseTimestamp(raw: string): number {
  const match =
    /^(?:(\d{1,3}):)?(\d{2}):(\d{2})[,.](\d{3})$/u.exec(raw.trim());
  if (!match) {
    throw new Error(`Invalid subtitle timestamp: "${raw}"`);
  }
  const hours = Number(match[1] ?? '0');
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  const millis = Number(match[4]);
  return hours * 3600 + minutes * 60 + seconds + millis / 1000;
}

/** Serializes segments into SubRip (.srt) timed captions. */
export function serializeSrt(
  segments: readonly TranscriptSegment[],
  options?: CaptionCueOptions
): string {
  const cues = buildCaptionCues(segments, options);
  if (cues.length === 0) return '';
  return `${cues
    .map(
      (cue) =>
        `${cue.index}\n${formatTimestamp(cue.start, ',')} --> ${formatTimestamp(
          cue.end,
          ','
        )}\n${cue.text}`
    )
    .join('\n\n')}\n`;
}

/** Serializes segments into WebVTT (.vtt) timed captions. */
export function serializeVtt(
  segments: readonly TranscriptSegment[],
  options?: CaptionCueOptions
): string {
  const cues = buildCaptionCues(segments, options);
  if (cues.length === 0) return 'WEBVTT\n';
  return `WEBVTT\n\n${cues
    .map(
      (cue) =>
        `${formatTimestamp(cue.start, '.')} --> ${formatTimestamp(
          cue.end,
          '.'
        )}\n${cue.text}`
    )
    .join('\n\n')}\n`;
}

/** Serializes segments into clean plain-text paragraphs (.txt). */
export function serializeTxt(
  segments: readonly TranscriptSegment[],
  options: TxtSerializeOptions = {}
): string {
  const includeSpeakers = options.includeSpeakers ?? true;
  const includeTimestamps = options.includeTimestamps ?? false;
  const lines: string[] = [];
  for (const seg of segments) {
    const text = seg.text.trim();
    if (!text) continue;
    const speaker = includeSpeakers ? (seg.speaker ?? '').trim() : '';
    const ts = includeTimestamps
      ? `[${formatShortClock(seg.start)}] `
      : '';
    const prefix = speaker ? `${speaker}: ` : '';
    lines.push(`${ts}${prefix}${text}`);
  }
  return lines.length > 0 ? `${lines.join('\n\n')}\n` : '';
}

function formatShortClock(seconds: number): string {
  const totalSecs = Math.max(0, Math.floor(seconds));
  const h = Math.floor(totalSecs / 3600);
  const m = Math.floor((totalSecs % 3600) / 60);
  const s = totalSecs % 60;
  return h > 0
    ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(
        s
      ).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Parses SubRip (.srt) or WebVTT (.vtt) text back into TranscriptSegments. */
export function parseCaptions(input: string): TranscriptSegment[] {
  const normalized = input.replace(/^\uFEFF/u, '').replace(/\r\n?/gu, '\n');
  const blocks = normalized.split(/\n{2,}/u);
  const segments: TranscriptSegment[] = [];

  for (const rawBlock of blocks) {
    const block = rawBlock.trim();
    if (
      !block ||
      block.startsWith('WEBVTT') ||
      block.startsWith('NOTE') ||
      block.startsWith('STYLE')
    ) {
      continue;
    }
    const lines = block.split('\n');
    const timingIdx = lines.findIndex((line) => line.includes('-->'));
    if (timingIdx < 0) continue;

    const timingLine = lines[timingIdx] ?? '';
    const [rawStart, rawEndWithSettings] = timingLine.split('-->');
    if (!rawStart || !rawEndWithSettings) continue;
    const rawEnd = rawEndWithSettings.trim().split(/\s+/u)[0] ?? '';

    const start = parseTimestamp(rawStart);
    const end = parseTimestamp(rawEnd);
    const body = lines
      .slice(timingIdx + 1)
      .join(' ')
      .trim();
    if (!body) continue;

    const speakerMatch = /^([^:\n]{1,48}):\s+(.+)$/u.exec(body);
    segments.push({
      id: `cue-${segments.length + 1}`,
      start,
      end,
      speaker: speakerMatch?.[1]?.trim() ?? '',
      text: speakerMatch?.[2]?.trim() ?? body,
    });
  }

  return segments;
}

const WINANSI_SPECIAL_CODES: Readonly<Record<number, number>> = {
  8364: 0x80,
  8218: 0x82,
  402: 0x83,
  8222: 0x84,
  8230: 0x85,
  8224: 0x86,
  8225: 0x87,
  710: 0x88,
  8240: 0x89,
  352: 0x8a,
  8249: 0x8b,
  338: 0x8c,
  381: 0x8e,
  8216: 0x91,
  8217: 0x92,
  8220: 0x93,
  8221: 0x94,
  8226: 0x95,
  8211: 0x96,
  8212: 0x97,
  732: 0x98,
  8482: 0x99,
  353: 0x9a,
  8250: 0x9b,
  339: 0x9c,
  382: 0x9e,
  376: 0x9f,
};

function toWinAnsiByte(codePoint: number): number | null {
  if (codePoint >= 0x20 && codePoint <= 0x7e) return codePoint;
  if (codePoint >= 0xa0 && codePoint <= 0xff) return codePoint;
  return WINANSI_SPECIAL_CODES[codePoint] ?? null;
}

function escapePdfWinAnsi(text: string): string {
  let out = '';
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0x3f;
    const byte = toWinAnsiByte(cp) ?? 0x3f;
    if (byte === 0x28 || byte === 0x29 || byte === 0x5c) {
      out += `\\${String.fromCharCode(byte)}`;
    } else if (byte >= 0x20 && byte <= 0x7e) {
      out += String.fromCharCode(byte);
    } else {
      out += `\\${byte.toString(8).padStart(3, '0')}`;
    }
  }
  return out;
}

function wrapLines(text: string, maxChars: number): string[] {
  const words = text.trim().split(/\s+/u).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Generates a zero-dependency A4 PDF 1.4 transcript document (Uint8Array)
 * using built-in Helvetica WinAnsiEncoding (supports English, Portuguese,
 * Spanish, French, German, and Western European diacritics in Workers/browsers).
 */
export function serializeWinAnsiPdf(
  segments: readonly TranscriptSegment[],
  options: PdfSerializeOptions = {}
): Uint8Array {
  const PAGE_W = 595;
  const PAGE_H = 842;
  const MARGIN_X = 54;
  const TOP_Y = 788;
  const BOTTOM_Y = 58;
  const includeSpeakers = options.includeSpeakers ?? true;

  const pages: string[][] = [[]];
  let page = pages[0]!;
  let y = TOP_Y;

  const ensureSpace = (needed: number) => {
    if (y - needed < BOTTOM_Y && page.length > 0) {
      page = [];
      pages.push(page);
      y = TOP_Y;
    }
  };

  const title = options.title?.trim();
  if (title) {
    for (const line of wrapLines(title, 52)) {
      page.push(
        `BT /F2 15 Tf 0.08 0.08 0.08 rg 1 0 0 1 ${MARGIN_X} ${y.toFixed(
          1
        )} Tm (${escapePdfWinAnsi(line)}) Tj ET`
      );
      y -= 20;
    }
    y -= 16;
  }

  for (const seg of segments) {
    const bodyLines = wrapLines(seg.text, 84);
    if (bodyLines.length === 0) continue;
    ensureSpace(30);
    const clock = formatShortClock(seg.start);
    const speaker = includeSpeakers ? (seg.speaker ?? '').trim() : '';
    const header = speaker ? `${clock}  ${speaker}` : clock;
    page.push(
      `BT /F2 10 Tf 0.2 0.2 0.2 rg 1 0 0 1 ${MARGIN_X} ${y.toFixed(
        1
      )} Tm (${escapePdfWinAnsi(header)}) Tj ET`
    );
    y -= 14;
    for (const line of bodyLines) {
      ensureSpace(14);
      page.push(
        `BT /F1 10.5 Tf 0.12 0.12 0.12 rg 1 0 0 1 ${MARGIN_X} ${y.toFixed(
          1
        )} Tm (${escapePdfWinAnsi(line)}) Tj ET`
      );
      y -= 14;
    }
    y -= 8;
  }

  // Object layout:
  // 1: Catalog, 2: Pages, 3: Font Regular, 4: Font Bold, 5+: Page & Stream pairs
  const objects: string[] = [];
  const pageObjIds: number[] = [];
  let nextId = 5;

  for (const cmds of pages) {
    const pageId = nextId++;
    const streamId = nextId++;
    pageObjIds.push(pageId);
    const content = cmds.join('\n');
    objects[pageId] =
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${streamId} 0 R >>\nendobj\n`;
    objects[streamId] =
      `${streamId} 0 obj\n<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n`;
  }

  objects[1] = `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`;
  objects[2] =
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds
      .map((id) => `${id} 0 R`)
      .join(' ')}] /Count ${pageObjIds.length} >>\nendobj\n`;
  objects[3] =
    `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n`;
  objects[4] =
    `4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n`;

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (let id = 1; id < nextId; id++) {
    offsets[id] = pdf.length;
    pdf += objects[id] ?? '';
  }
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${nextId}\n0000000000 65535 f \n`;
  for (let id = 1; id < nextId; id++) {
    pdf += `${String(offsets[id] ?? 0).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${nextId} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) {
    bytes[i] = pdf.charCodeAt(i) & 0xff;
  }
  return bytes;
}

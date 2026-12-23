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
/** Joins two adjacent passages, omitting artificial spaces between CJK glyphs. */
export declare function joinSegmentText(leftText: string, rightText: string): string;
/**
 * Merges consecutive segments spoken by the same speaker into readable turns,
 * splitting only when word count, duration, or pause gap exceeds thresholds.
 */
export declare function mergeSpeakerTurns(segments: readonly TranscriptSegment[], options?: MergeTurnsOptions): TranscriptSegment[];
/**
 * Renames or swaps speaker labels across all segments in a single atomic pass,
 * preventing cascading collisions (e.g. swapping Speaker A <-> Speaker B).
 */
export declare function renameSpeakers(segments: readonly TranscriptSegment[], mapping: Readonly<Record<string, string>>): TranscriptSegment[];
/**
 * Splits long speaker turns into short, proportionally timed subtitle cues
 * suitable for SRT and WebVTT export without fragmenting DOCX/TXT paragraphs.
 */
export declare function buildCaptionCues(segments: readonly TranscriptSegment[], options?: CaptionCueOptions): CaptionCue[];
export declare function formatTimestamp(seconds: number, separator: ',' | '.'): string;
export declare function parseTimestamp(raw: string): number;
/** Serializes segments into SubRip (.srt) timed captions. */
export declare function serializeSrt(segments: readonly TranscriptSegment[], options?: CaptionCueOptions): string;
/** Serializes segments into WebVTT (.vtt) timed captions. */
export declare function serializeVtt(segments: readonly TranscriptSegment[], options?: CaptionCueOptions): string;
/** Serializes segments into clean plain-text paragraphs (.txt). */
export declare function serializeTxt(segments: readonly TranscriptSegment[], options?: TxtSerializeOptions): string;
/** Parses SubRip (.srt) or WebVTT (.vtt) text back into TranscriptSegments. */
export declare function parseCaptions(input: string): TranscriptSegment[];
/**
 * Generates a zero-dependency A4 PDF 1.4 transcript document (Uint8Array)
 * using built-in Helvetica WinAnsiEncoding (supports English, Portuguese,
 * Spanish, French, German, and Western European diacritics in Workers/browsers).
 */
export declare function serializeWinAnsiPdf(segments: readonly TranscriptSegment[], options?: PdfSerializeOptions): Uint8Array;

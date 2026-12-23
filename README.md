# transcript-formats

Zero-dependency, edge-safe TypeScript utilities for working with speech-to-text transcripts in **Node.js, Deno, Bun, Cloudflare Workers, and browsers**:

- **`mergeSpeakerTurns`** — merge consecutive word/sentence ASR segments from the same speaker into readable paragraphs (with CJK-aware spacing so Chinese and Japanese passages never gain spurious spaces).
- **`renameSpeakers`** — batch-rename or atomically swap speaker labels (`Speaker A` ↔ `Speaker B`) in a single pass without cascading overwrites.
- **`buildCaptionCues` / `serializeSrt` / `serializeVtt`** — split long transcript paragraphs into balanced, proportionally timed **SRT** and **WebVTT** subtitle cues (~6 seconds / 18 words) while keeping paragraphs intact for document exports.
- **`parseCaptions`** — parse `.srt` and `.vtt` subtitle files back into structured `TranscriptSegment[]` objects.
- **`serializeTxt` & `serializeWinAnsiPdf`** — export clean plain-text transcripts or deterministic **A4 PDF 1.4** documents (`Uint8Array`) using built-in Helvetica `WinAnsiEncoding` (supports English, Brazilian Portuguese, Spanish, French, German, and Western European diacritics with zero font or WASM bundle bloat).

Extracted from the open formatting core behind [**Transcrever**](https://transcrever.net/) — a web-based audio and video transcription workbench with synchronized audio review, speaker diarization, and [TXT, DOCX, PDF, SRT, and VTT exports](https://transcrever.net/gerador-de-legendas).

## Install

```bash
# npm / pnpm / yarn
npm install transcript-formats

# JSR (Deno / Node / Cloudflare Workers)
npx jsr add @hx23840/transcript-formats
```

## Quick Start

```ts
import {
  mergeSpeakerTurns,
  renameSpeakers,
  serializeSrt,
  serializeVtt,
  serializeTxt,
  serializeWinAnsiPdf,
  parseCaptions,
} from 'transcript-formats';

const rawSegments = [
  { start: 0.0, end: 2.4, speaker: 'spk_0', text: 'Olá, bom dia.' },
  { start: 2.6, end: 7.8, speaker: 'spk_0', text: 'Vamos revisar os trechos da entrevista gravada?' },
  { start: 8.1, end: 13.5, speaker: 'spk_1', text: 'Claro, os dados do benchmark já estão abertos.' },
];

// 1. Merge consecutive turns by the same speaker
const turns = mergeSpeakerTurns(rawSegments, { maxWords: 60, maxDurationSeconds: 30 });

// 2. Rename neutral diarization labels in one atomic pass
const named = renameSpeakers(turns, {
  spk_0: 'Mariana',
  spk_1: ' Rafael',
});

// 3. Export TXT, timed SRT / WebVTT captions, or a zero-dependency A4 PDF 1.4
const txt = serializeTxt(named, { includeTimestamps: true });
const srt = serializeSrt(named, { maxWords: 16, maxDurationSeconds: 6 });
const vtt = serializeVtt(named);
const pdfBytes = serializeWinAnsiPdf(named, { title: 'Entrevista — Transcrição Revisada' });

// 4. Parse SRT or VTT back into structured segments
const roundTripped = parseCaptions(srt);
```

## Related Open Benchmarks & Browser Tools

- **919-recording Brazilian Portuguese ASR Benchmark (`FLEURS pt-BR`)**: [Gemini Transcribe 1 vs. AssemblyAI Universal-3.5 Pro](https://transcrever.net/en/blog/gemini-transcribe-vs-assemblyai-pt-br) ([versão em português](https://transcrever.net/blog/gemini-transcribe-vs-assemblyai-pt-br) · [methodology](https://transcrever.net/como-testamos-transcricao-pt-br))
- **Zero-upload browser utilities**: [OGG/OPUS to MP3 Converter](https://transcrever.net/en/ogg-to-mp3-converter) · [Extract Audio from Video](https://transcrever.net/en/extract-audio-from-video) · [Japanese Offline Browser ASR/TTS](https://transcrever.net/ja/mojiokoshi-browser)

## License

MIT © [Transcrever](https://transcrever.net/)

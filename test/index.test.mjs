import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildCaptionCues,
  mergeSpeakerTurns,
  parseCaptions,
  renameSpeakers,
  serializeSrt,
  serializeTxt,
  serializeVtt,
  serializeWinAnsiPdf,
} from '../dist/index.js';

test('mergeSpeakerTurns groups consecutive turns and respects CJK / Latin spacing', () => {
  const merged = mergeSpeakerTurns([
    { start: 0, end: 2.1, speaker: 'Maria', text: 'Olá, bom dia.' },
    { start: 2.4, end: 5.0, speaker: 'Maria', text: 'Vamos revisar a entrevista?' },
    { start: 5.2, end: 8.0, speaker: 'João', text: 'Claro, pode começar.' },
  ]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].text, 'Olá, bom dia. Vamos revisar a entrevista?');
  assert.equal(merged[0].end, 5.0);

  const cjk = mergeSpeakerTurns([
    { start: 0, end: 1.5, speaker: '話者A', text: 'こんにちは。' },
    { start: 1.7, end: 3.2, speaker: '話者A', text: '文字起こしのテストです。' },
  ]);
  assert.equal(cjk.length, 1);
  assert.equal(cjk[0].text, 'こんにちは。文字起こしのテストです。');
});

test('renameSpeakers atomically swaps speaker labels without collision', () => {
  const segments = [
    { start: 0, end: 2, speaker: 'Speaker A', text: 'Primeira fala.' },
    { start: 2, end: 4, speaker: 'Speaker B', text: 'Segunda fala.' },
  ];
  const swapped = renameSpeakers(segments, {
    'Speaker A': 'Speaker B',
    'Speaker B': 'Speaker A',
  });
  assert.equal(swapped[0].speaker, 'Speaker B');
  assert.equal(swapped[1].speaker, 'Speaker A');
});

test('serializeSrt, serializeVtt, and parseCaptions round-trip timed cues', () => {
  const segments = [
    {
      start: 0,
      end: 12,
      speaker: 'Luciana',
      text: 'Este é um parágrafo mais longo de entrevista em português do Brasil para testar a divisão automática em legendas curtas e legíveis no vídeo.',
    },
  ];
  const cues = buildCaptionCues(segments, { maxWords: 12, maxDurationSeconds: 6 });
  assert.ok(cues.length >= 2);
  assert.match(cues[0].text, /^Luciana: /u);
  assert.doesNotMatch(cues[1].text, /^Luciana: /u);

  const srt = serializeSrt(segments, { maxWords: 12 });
  assert.match(srt, /00:00:00,000 --> /u);
  const parsedSrt = parseCaptions(srt);
  assert.equal(parsedSrt.length, cues.length);
  assert.equal(parsedSrt[0].speaker, 'Luciana');

  const vtt = serializeVtt(segments, { maxWords: 12 });
  assert.match(vtt, /^WEBVTT\n\n00:00:00\.000 --> /u);
  assert.equal(parseCaptions(vtt).length, cues.length);
});

test('serializeTxt and serializeWinAnsiPdf emit clean paragraphs and valid PDF 1.4', () => {
  const segments = [
    { start: 65, end: 72, speaker: 'Entrevistadora', text: 'Qual foi o resultado em São Paulo?' },
  ];
  const txt = serializeTxt(segments, { includeTimestamps: true });
  assert.equal(txt, '[01:05] Entrevistadora: Qual foi o resultado em São Paulo?\n');

  const pdfBytes = serializeWinAnsiPdf(segments, { title: 'Entrevista — São Paulo' });
  const header = new TextDecoder('latin1').decode(pdfBytes.subarray(0, 8));
  const tail = new TextDecoder('latin1').decode(pdfBytes.subarray(pdfBytes.length - 8));
  assert.equal(header, '%PDF-1.4');
  assert.match(tail, /%%EOF/u);
});

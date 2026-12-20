// language: Node 22+ ESM | Open-Source Voice Cloning & WhatsApp PTT Humanizer Engine (Chatterbox ZeroGPU + Coqui XTTS-v2 Cross-Lingual + Self-Hosted/Colab + Fish Audio + ElevenLabs + Edge Neural + AES-256-GCM + Clean ffmpeg DSP)
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { EdgeTTS } from '@andresaya/edge-tts';

const execFileAsync = promisify(execFile);

export const VOICE_LANGUAGES = [
  { id: 'auto', label: 'Mesmo idioma do texto (Auto)', chatterbox: 'pt', xtts: 'Portuguese', edgeLocale: 'pt-BR', translateCode: '' },
  { id: 'pt-BR', label: 'Português (Brasil)', chatterbox: 'pt', xtts: 'Portuguese', edgeLocale: 'pt-BR', translateCode: 'pt', regionalHint: 'português brasileiro natural de WhatsApp, informal e direto, sem parecer texto de e-mail' },
  { id: 'es-MX', label: 'Espanhol (México)', chatterbox: 'es', xtts: 'Spanish', edgeLocale: 'es-MX', translateCode: 'es', regionalHint: 'espanhol mexicano natural de WhatsApp (use expressões leves e naturais do México como "¿qué tal?", "me avisas", "con gusto", "pago pendiente", nunca use "vosotros" nem gírias da Espanha)' },
  { id: 'es-ES', label: 'Espanhol (Espanha / Neutro)', chatterbox: 'es', xtts: 'Spanish', edgeLocale: 'es-ES', translateCode: 'es', regionalHint: 'espanhol natural, claro e humano para áudio de WhatsApp' },
  { id: 'es-LATAM', label: 'Espanhol (LATAM / Colômbia)', chatterbox: 'es', xtts: 'Spanish', edgeLocale: 'es-CO', translateCode: 'es', regionalHint: 'espanhol latino-americano neutro, natural e humano para áudio de WhatsApp' },
  { id: 'es-AR', label: 'Espanhol (Argentina)', chatterbox: 'es', xtts: 'Spanish', edgeLocale: 'es-AR', translateCode: 'es', regionalHint: 'espanhol argentino natural e próximo para áudio de WhatsApp' },
  { id: 'en-US', label: 'Inglês (Estados Unidos)', chatterbox: 'en', xtts: 'English', edgeLocale: 'en-US', translateCode: 'en', regionalHint: 'natural conversational American English for a short WhatsApp voice note' },
  { id: 'fr-FR', label: 'Francês', chatterbox: 'fr', xtts: 'French', edgeLocale: 'fr-FR', translateCode: 'fr', regionalHint: 'français naturel et fluide pour un message vocal WhatsApp' },
  { id: 'it-IT', label: 'Italiano', chatterbox: 'it', xtts: 'Italian', edgeLocale: 'it-IT', translateCode: 'it', regionalHint: 'italiano naturale e diretto per un vocale WhatsApp' },
  { id: 'de-DE', label: 'Alemão', chatterbox: 'de', xtts: 'German', edgeLocale: 'de-DE', translateCode: 'de', regionalHint: 'natürliches, lockeres Deutsch für eine WhatsApp-Sprachnachricht' },
];

export const VOICE_STYLES = {
  natural: {
    id: 'natural',
    label: 'Natural WhatsApp',
    description: 'Fala solta e humana como áudio gravado na hora no celular',
    exaggeration: 0.48,
    temperature: 0.72,
    cfgWeight: 0.50,
    ratePct: 0,
    pitchHz: 0,
    tempo: 1.0,
    pitchSemitones: 0,
  },
  comercial: {
    id: 'comercial',
    label: 'Comercial / Vendas',
    description: 'Ritmo confiante e objetivo, ideal para recuperação e fechamento',
    exaggeration: 0.60,
    temperature: 0.70,
    cfgWeight: 0.52,
    ratePct: 4,
    pitchHz: 0,
    tempo: 1.03,
    pitchSemitones: 0,
  },
  calmo: {
    id: 'calmo',
    label: 'Calma / Empática',
    description: 'Tom acolhedor e tranquilo, ótimo para atendimento e quebra de objeção',
    exaggeration: 0.36,
    temperature: 0.66,
    cfgWeight: 0.46,
    ratePct: -4,
    pitchHz: 0,
    tempo: 0.96,
    pitchSemitones: 0,
  },
  urgente: {
    id: 'urgente',
    label: 'Animada / Urgente',
    description: 'Energia alta e ritmo ágil para última chamada ou oferta relâmpago',
    exaggeration: 0.72,
    temperature: 0.78,
    cfgWeight: 0.55,
    ratePct: 7,
    pitchHz: 0,
    tempo: 1.06,
    pitchSemitones: 0,
  },
  executivo: {
    id: 'executivo',
    label: 'Firme / Executiva',
    description: 'Pausada e séria para consultoria e tickets altos',
    exaggeration: 0.40,
    temperature: 0.64,
    cfgWeight: 0.58,
    ratePct: -2,
    pitchHz: 0,
    tempo: 0.98,
    pitchSemitones: 0,
  },
  amigavel: {
    id: 'amigavel',
    label: 'Próxima / Descontraída',
    description: 'Leve e simpática, como um amigo avisando no privado',
    exaggeration: 0.56,
    temperature: 0.76,
    cfgWeight: 0.48,
    ratePct: 2,
    pitchHz: 0,
    tempo: 1.02,
    pitchSemitones: 0,
  },
};

export const MIC_PROFILES = {
  whatsapp_real: {
    id: 'whatsapp_real',
    label: 'WhatsApp Real (Mic Celular Limpo)',
    description: 'Timbre natural de celular (85Hz–9.8kHz) + room tone sutil + Opus 36kbps VoIP sem distorção',
    bitrate: '36k',
  },
  celular_limpo: {
    id: 'celular_limpo',
    label: 'Celular HD (Sala Silenciosa)',
    description: 'Voz limpa e aberta (75Hz–11kHz) sem ruído audível + Opus 40kbps',
    bitrate: '40k',
  },
  ambiente_movimento: {
    id: 'ambiente_movimento',
    label: 'Ambiente / Rua Sutil',
    description: 'Textura leve de áudio gravado fora do estúdio + Opus 32kbps',
    bitrate: '32k',
  },
  estudio: {
    id: 'estudio',
    label: 'Estúdio Limpo (Sem Filtro)',
    description: 'Apenas nivelamento EBU R128 + conversão nativa OGG/Opus 48kbps',
    bitrate: '48k',
  },
};

export const PRESET_VOICES = [
  // Português BR
  { id: 'edge:pt-BR-AntonioNeural', name: 'Antônio · BR', gender: 'male', lang: 'pt-BR', edgeVoice: 'pt-BR-AntonioNeural', multilingual: false, tag: 'Masculina · Natural BR', styleDefault: 'natural' },
  { id: 'edge:pt-BR-FranciscaNeural', name: 'Francisca · BR', gender: 'female', lang: 'pt-BR', edgeVoice: 'pt-BR-FranciscaNeural', multilingual: false, tag: 'Feminina · Natural BR', styleDefault: 'natural' },
  { id: 'edge:pt-BR-ThalitaMultilingualNeural', name: 'Thalita · Multi BR', gender: 'female', lang: 'pt-BR', edgeVoice: 'pt-BR-ThalitaMultilingualNeural', multilingual: true, tag: 'Feminina · Conversacional Multi', styleDefault: 'amigavel' },
  // Espanhol México
  { id: 'edge:es-MX-JorgeNeural', name: 'Jorge · México', gender: 'male', lang: 'es-MX', edgeVoice: 'es-MX-JorgeNeural', multilingual: false, tag: 'Masculina · Espanhol MX', styleDefault: 'natural' },
  { id: 'edge:es-MX-DaliaNeural', name: 'Dalia · México', gender: 'female', lang: 'es-MX', edgeVoice: 'es-MX-DaliaNeural', multilingual: false, tag: 'Feminina · Espanhol MX', styleDefault: 'natural' },
  // Espanhol Espanha / Neutro
  { id: 'edge:es-ES-AlvaroNeural', name: 'Álvaro · Espanha', gender: 'male', lang: 'es-ES', edgeVoice: 'es-ES-AlvaroNeural', multilingual: false, tag: 'Masculina · Espanhol ES', styleDefault: 'natural' },
  { id: 'edge:es-ES-ElviraNeural', name: 'Elvira · Espanha', gender: 'female', lang: 'es-ES', edgeVoice: 'es-ES-ElviraNeural', multilingual: false, tag: 'Feminina · Espanhol ES', styleDefault: 'natural' },
  // Espanhol LATAM
  { id: 'edge:es-CO-GonzaloNeural', name: 'Gonzalo · LATAM', gender: 'male', lang: 'es-LATAM', edgeVoice: 'es-CO-GonzaloNeural', multilingual: false, tag: 'Masculina · Espanhol CO', styleDefault: 'natural' },
  { id: 'edge:es-CO-SalomeNeural', name: 'Salomé · LATAM', gender: 'female', lang: 'es-LATAM', edgeVoice: 'es-CO-SalomeNeural', multilingual: false, tag: 'Feminina · Espanhol CO', styleDefault: 'natural' },
  { id: 'edge:es-AR-TomasNeural', name: 'Tomás · Argentina', gender: 'male', lang: 'es-AR', edgeVoice: 'es-AR-TomasNeural', multilingual: false, tag: 'Masculina · Espanhol AR', styleDefault: 'natural' },
  { id: 'edge:es-AR-ElenaNeural', name: 'Elena · Argentina', gender: 'female', lang: 'es-AR', edgeVoice: 'es-AR-ElenaNeural', multilingual: false, tag: 'Feminina · Espanhol AR', styleDefault: 'natural' },
  // Inglês & Multilíngue (falam PT, ES, EN mantendo o mesmo timbre!)
  { id: 'edge:en-US-AndrewMultilingualNeural', name: 'Andrew · Multi', gender: 'male', lang: 'en-US', edgeVoice: 'en-US-AndrewMultilingualNeural', multilingual: true, tag: 'Masculina · Multi (PT/ES/EN)', styleDefault: 'comercial' },
  { id: 'edge:en-US-AvaMultilingualNeural', name: 'Ava · Multi', gender: 'female', lang: 'en-US', edgeVoice: 'en-US-AvaMultilingualNeural', multilingual: true, tag: 'Feminina · Multi (PT/ES/EN)', styleDefault: 'amigavel' },
  { id: 'edge:en-US-BrianMultilingualNeural', name: 'Brian · Multi Grave', gender: 'male', lang: 'en-US', edgeVoice: 'en-US-BrianMultilingualNeural', multilingual: true, tag: 'Masculina · Grave Multi', styleDefault: 'executivo' },
  { id: 'edge:en-US-EmmaMultilingualNeural', name: 'Emma · Multi Jovem', gender: 'female', lang: 'en-US', edgeVoice: 'en-US-EmmaMultilingualNeural', multilingual: true, tag: 'Feminina · Jovem Multi', styleDefault: 'natural' },
  // Outros idiomas europeus
  { id: 'edge:fr-FR-HenriNeural', name: 'Henri · França', gender: 'male', lang: 'fr-FR', edgeVoice: 'fr-FR-HenriNeural', multilingual: false, tag: 'Masculina · Francês', styleDefault: 'natural' },
  { id: 'edge:fr-FR-YvetteNeural', name: 'Yvette · França', gender: 'female', lang: 'fr-FR', edgeVoice: 'fr-FR-YvetteNeural', multilingual: false, tag: 'Feminina · Francês', styleDefault: 'natural' },
  { id: 'edge:it-IT-DiegoNeural', name: 'Diego · Itália', gender: 'male', lang: 'it-IT', edgeVoice: 'it-IT-DiegoNeural', multilingual: false, tag: 'Masculina · Italiano', styleDefault: 'natural' },
  { id: 'edge:it-IT-ElsaNeural', name: 'Elsa · Itália', gender: 'female', lang: 'it-IT', edgeVoice: 'it-IT-ElsaNeural', multilingual: false, tag: 'Feminina · Italiano', styleDefault: 'natural' },
  { id: 'edge:de-DE-ChristophNeural', name: 'Christoph · Alemanha', gender: 'male', lang: 'de-DE', edgeVoice: 'de-DE-ChristophNeural', multilingual: false, tag: 'Masculina · Alemão', styleDefault: 'natural' },
  { id: 'edge:de-DE-TanjaNeural', name: 'Tanja · Alemanha', gender: 'female', lang: 'de-DE', edgeVoice: 'de-DE-TanjaNeural', multilingual: false, tag: 'Feminina · Alemão', styleDefault: 'natural' },
];

export const DEFAULT_VOICE_ENGINE_CONFIG = {
  engineMode: 'auto_opensource', // auto_opensource | chatterbox_hf | edge_neural | self_hosted | elevenlabs | fish_audio
  hfToken: '',
  customUrl: '',
  customApiKey: '',
  customModel: 'chatterbox',
  elevenLabsKey: '',
  fishAudioKey: '',
  defaultMicProfile: 'celular_limpo',
  defaultStyle: 'natural',
  defaultLang: 'auto',
  defaultDeliveryMode: 'audio_plus_links',
  // NEVER silently swap a cloned voice for a stock Edge voice — that was the "voz errada" bug
  fallbackToNeural: false,
};

const CHATTERBOX_SPACES = [
  {
    id: 'chatterbox_v3',
    label: 'Chatterbox Multilingual V3 (ZeroGPU)',
    baseUrl: 'https://resembleai-chatterbox-multilingual-tts-v3.hf.space',
    fnName: 'generate_tts_audio',
    buildData: (text, langCode, fileObj, { exaggeration, temperature, seed, cfgWeight }) => [
      text,
      fileObj,
      langCode,
      exaggeration,
      temperature,
      seed,
      cfgWeight,
    ],
  },
  {
    id: 'chatterbox_v2',
    label: 'Chatterbox Multilingual V2 (ZeroGPU)',
    baseUrl: 'https://resembleai-chatterbox-multilingual-tts.hf.space',
    fnName: 'generate_tts_audio',
    buildData: (text, langCode, fileObj, { exaggeration, temperature, seed, cfgWeight }) => [
      text,
      langCode,
      fileObj,
      exaggeration,
      temperature,
      seed,
      cfgWeight,
    ],
  },
];

const XTTS_CPU_SPACES = [
  {
    id: 'xtts_jymnils',
    label: 'Coqui XTTS-v2 Cross-Lingual (CPU Grátis #1)',
    baseUrl: 'https://jymnils-voice-cloning-xtts-v2.hf.space',
  },
  {
    id: 'xtts_yemenedu',
    label: 'Coqui XTTS-v2 Cross-Lingual (CPU Grátis #2)',
    baseUrl: 'https://yemenedu-voice-cloning-xtts-v2.hf.space',
  },
  {
    id: 'xtts_minsus',
    label: 'Coqui XTTS-v2 Cross-Lingual (CPU Grátis #3)',
    baseUrl: 'https://minsus-voice-cloning-xtts-v2.hf.space',
  },
];

// Ephemeral one-time in-memory reference WAV token store (never writes unencrypted voice to disk)
const tempVoiceRefs = new Map(); // token -> { buffer, expiresAt }

export function registerTempVoiceRef(wavBuffer, ttlMs = 150_000) {
  const now = Date.now();
  for (const [k, v] of tempVoiceRefs.entries()) {
    if (!v || v.expiresAt <= now) tempVoiceRefs.delete(k);
  }
  const token = crypto.randomBytes(24).toString('hex');
  tempVoiceRefs.set(token, { buffer: wavBuffer, expiresAt: now + ttlMs });
  return token;
}

export function consumeTempVoiceRef(token) {
  const clean = String(token || '').replace(/\.wav$/i, '').trim();
  if (!clean) return null;
  const item = tempVoiceRefs.get(clean);
  if (!item) return null;
  if (item.expiresAt <= Date.now()) {
    tempVoiceRefs.delete(clean);
    return null;
  }
  return item.buffer;
}

export function releaseTempVoiceRef(token) {
  const clean = String(token || '').replace(/\.wav$/i, '').trim();
  if (clean) tempVoiceRefs.delete(clean);
}
const cachedVoiceKeys = new Map();
export function getVoiceCryptoKey(dataDir) {
  if (process.env.VOICE_CRYPTO_KEY && String(process.env.VOICE_CRYPTO_KEY).trim().length >= 16) {
    return crypto.createHash('sha256').update(String(process.env.VOICE_CRYPTO_KEY).trim()).digest();
  }
  const cacheKey = path.resolve(String(dataDir || '.'));
  if (cachedVoiceKeys.has(cacheKey)) return cachedVoiceKeys.get(cacheKey);
  const keyFile = path.join(dataDir, '.voice.key');
  try {
    if (fs.existsSync(keyFile)) {
      const hex = fs.readFileSync(keyFile, 'utf8').trim();
      if (/^[a-f0-9]{64}$/i.test(hex)) {
        const buf = Buffer.from(hex, 'hex');
        cachedVoiceKeys.set(cacheKey, buf);
        return buf;
      }
    }
  } catch {}
  const key = crypto.randomBytes(32);
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(keyFile, key.toString('hex'), { encoding: 'utf8', mode: 0o600 });
  } catch {}
  cachedVoiceKeys.set(cacheKey, key);
  return key;
}

export function encryptVoiceBuffer(plainBuf, dataDir) {
  const key = getVoiceCryptoKey(dataDir);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainBuf), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([Buffer.from('DVC1'), iv, tag, encrypted]);
}

export function decryptVoiceBuffer(storedBuf, dataDir) {
  if (!Buffer.isBuffer(storedBuf) || storedBuf.length < 32) return storedBuf;
  if (storedBuf.subarray(0, 4).toString('utf8') !== 'DVC1') return storedBuf;
  const key = getVoiceCryptoKey(dataDir);
  const iv = storedBuf.subarray(4, 16);
  const tag = storedBuf.subarray(16, 32);
  const enc = storedBuf.subarray(32);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]);
}

// ---- ffmpeg Detection & Audio DSP Utilities ----
let ffmpegAvailableCache = null;
export async function hasFfmpeg() {
  if (ffmpegAvailableCache !== null) return ffmpegAvailableCache;
  try {
    await execFileAsync('ffmpeg', ['-version'], { timeout: 4000 });
    ffmpegAvailableCache = true;
  } catch {
    ffmpegAvailableCache = false;
  }
  return ffmpegAvailableCache;
}

async function runFfmpeg(args, timeoutMs = 45000) {
  const { stdout, stderr } = await execFileAsync('ffmpeg', args, {
    timeout: timeoutMs,
    maxBuffer: 12 * 1024 * 1024,
  });
  return { stdout, stderr };
}

function makeTempDir(prefix = 'dsp-voice-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function cleanupTempDir(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
}

function parseDurationFromFfmpegStderr(stderr = '') {
  const m = /Duration:\s*(\d{2}):(\d{2}):(\d{2}\.\d+)/i.exec(String(stderr));
  if (!m) return 0;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

function computeWaveformFromPcm16(pcmBuf) {
  const totalSamples = Math.floor((pcmBuf?.length || 0) / 2);
  const bars = new Uint8Array(64);
  if (totalSamples < 64) {
    for (let i = 0; i < 64; i++) {
      bars[i] = Math.round(18 + Math.sin(i * 0.45) * 14 + ((i * 19) % 24));
    }
    return bars;
  }
  const chunk = Math.max(1, Math.floor(totalSamples / 64));
  const raw = new Float64Array(64);
  let maxRms = 1e-6;
  for (let b = 0; b < 64; b++) {
    const start = b * chunk;
    const end = Math.min(totalSamples, start + chunk);
    let sumSq = 0;
    for (let s = start; s < end; s++) {
      const sample = pcmBuf.readInt16LE(s * 2) / 32768;
      sumSq += sample * sample;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - start));
    raw[b] = rms;
    if (rms > maxRms) maxRms = rms;
  }
  for (let b = 0; b < 64; b++) {
    const norm = Math.pow(raw[b] / maxRms, 0.72);
    bars[b] = Math.max(2, Math.min(100, Math.round(norm * 100)));
  }
  return bars;
}

function estimateWavDurationAndWaveform(buf) {
  try {
    if (buf.length > 44 && buf.subarray(0, 4).toString('ascii') === 'RIFF') {
      const byteRate = buf.readUInt32LE(28) || 32000;
      const dataIdx = buf.indexOf(Buffer.from('data'));
      const dataStart = dataIdx >= 0 ? dataIdx + 8 : 44;
      const pcm = buf.subarray(dataStart);
      const sec = Math.max(1, Math.round(pcm.length / byteRate));
      return { seconds: sec, waveform: computeWaveformFromPcm16(pcm) };
    }
  } catch {}
  const approxSec = Math.max(2, Math.round((buf?.length || 8000) / 4000));
  return { seconds: approxSec, waveform: computeWaveformFromPcm16(null) };
}

// Condition uploaded voice reference into clean 24kHz mono WAV (optimal for zero-shot cloning)
export async function prepareVoiceReferenceWav(inputBuffer, originalExt = '.ogg', { maxSec = 30, skipLoudnorm = false } = {}) {
  const ffOk = await hasFfmpeg();
  const limitSec = Math.max(4, Math.min(30, Number(maxSec) || 30));
  if (!ffOk) {
    const est = estimateWavDurationAndWaveform(inputBuffer);
    return {
      wavBuffer: inputBuffer,
      durationSec: est.seconds,
      quality: est.seconds >= 8 ? 'boa' : 'curta',
      conditioned: false,
      mimetype: originalExt.endsWith('.wav') ? 'audio/wav' : 'audio/ogg',
      sampleCount: 1,
    };
  }
  const tmp = makeTempDir('dsp-ref-');
  try {
    const safeExt = /\.[a-z0-9]{2,5}$/i.test(originalExt) ? originalExt : '.bin';
    const inFile = path.join(tmp, `in${safeExt}`);
    const outFile = path.join(tmp, 'ref.wav');
    fs.writeFileSync(inFile, inputBuffer);

    // Keep as much natural timbre as possible for zero-shot cloning
    const filterSteps = [
      'highpass=f=70',
      'lowpass=f=12000',
      'silenceremove=start_periods=1:start_duration=0.08:start_threshold=-50dB:detection=peak',
      'areverse',
      'silenceremove=start_periods=1:start_duration=0.08:start_threshold=-50dB:detection=peak',
      'areverse',
    ];
    if (!skipLoudnorm) filterSteps.push('loudnorm=I=-19:TP=-2.5:LRA=12');
    const filter = filterSteps.join(',');

    let stderr = '';
    let needFallback = false;
    try {
      const res = await runFfmpeg([
        '-y', '-i', inFile,
        '-t', String(limitSec),
        '-af', filter,
        '-ac', '1',
        '-ar', '24000',
        '-c:a', 'pcm_s16le',
        outFile,
      ], 35000);
      stderr = res.stderr || '';
      const trimmedSize = fs.existsSync(outFile) ? fs.statSync(outFile).size : 0;
      if (trimmedSize < 48044) needFallback = true; // <1s left after silence trim (quiet mic)
    } catch {
      needFallback = true;
    }

    if (needFallback) {
      // Fallback without silenceremove so quiet mic recordings are preserved cleanly
      const fbFilter = skipLoudnorm ? 'highpass=f=70,lowpass=f=12000' : 'highpass=f=70,lowpass=f=12000,loudnorm=I=-19:TP=-2.5:LRA=12';
      const res2 = await runFfmpeg([
        '-y', '-i', inFile,
        '-t', String(limitSec),
        '-af', fbFilter,
        '-ac', '1',
        '-ar', '24000',
        '-c:a', 'pcm_s16le',
        outFile,
      ], 35000);
      stderr = res2.stderr || '';
    }

    const wavBuffer = fs.readFileSync(outFile);
    const pcmLen = Math.max(0, wavBuffer.length - 44);
    const durationSec = Math.max(1, Math.round(pcmLen / (24000 * 2) * 10) / 10) || Math.round(parseDurationFromFfmpegStderr(stderr));
    const quality = durationSec >= 10 ? 'otima' : durationSec >= 6 ? 'boa' : 'curta';
    return {
      wavBuffer,
      durationSec,
      quality,
      conditioned: true,
      mimetype: 'audio/wav',
      sampleCount: 1,
    };
  } finally {
    cleanupTempDir(tmp);
  }
}

// Condition and stitch 1..5 voice reference clips into a single clean 24kHz mono WAV (15-18s Qwen3 sweet spot, single-pass loudnorm)
export async function prepareMultiVoiceReferenceWav(samples = []) {
  const list = Array.isArray(samples) ? samples.filter((s) => Buffer.isBuffer(s?.buffer) && s.buffer.length >= 512).slice(0, 5) : [];
  if (!list.length) {
    throw new Error('Envie ao menos 1 áudio válido de voz (5s a 30s).');
  }
  if (list.length === 1) {
    return prepareVoiceReferenceWav(list[0].buffer, list[0].ext || '.ogg');
  }

  const ffOk = await hasFfmpeg();
  if (!ffOk) {
    return prepareVoiceReferenceWav(list[0].buffer, list[0].ext || '.ogg');
  }

  // Proportional per-clip budget so 2..5 clips fit inside the 14-18s Qwen3-TTS 1.7B fidelity sweet spot
  const perClipCap = list.length === 2 ? 9 : list.length === 3 ? 6 : list.length === 4 ? 5 : 4;
  const cleaned = [];
  for (const item of list) {
    const c = await prepareVoiceReferenceWav(item.buffer, item.ext || '.ogg', { maxSec: perClipCap, skipLoudnorm: true });
    if (c?.wavBuffer && c.wavBuffer.length > 480) {
      cleaned.push(c);
    }
  }
  if (!cleaned.length) {
    throw new Error('Não foi possível processar os áudios enviados. Tente arquivos .ogg, .mp3, .m4a ou .wav.');
  }
  if (cleaned.length === 1) {
    return prepareVoiceReferenceWav(list[0].buffer, list[0].ext || '.ogg');
  }

  const tmp = makeTempDir('dsp-mref-');
  try {
    const args = ['-y'];
    const filterParts = [];
    const concatInputs = [];
    // Input 0: 180ms clean silence spacer (24kHz mono)
    args.push('-f', 'lavfi', '-t', '0.18', '-i', 'anullsrc=r=24000:cl=mono');
    for (let i = 0; i < cleaned.length; i++) {
      const f = path.join(tmp, `clip_${i}.wav`);
      fs.writeFileSync(f, cleaned[i].wavBuffer);
      args.push('-i', f);
      const inIdx = i + 1;
      filterParts.push(`[${inIdx}:a]aformat=sample_rates=24000:channel_layouts=mono[c${i}]`);
      concatInputs.push(`[c${i}]`);
      if (i < cleaned.length - 1) {
        concatInputs.push('[0:a]');
      }
    }
    const outFile = path.join(tmp, 'merged_ref.wav');
    const fc = `${filterParts.join(';')};${concatInputs.join('')}concat=n=${concatInputs.length}:v=0:a=1,loudnorm=I=-19:TP=-2.5:LRA=12[out]`;
    args.push('-filter_complex', fc, '-map', '[out]', '-t', '18', '-ac', '1', '-ar', '24000', '-c:a', 'pcm_s16le', outFile);
    await runFfmpeg(args, 45000);

    const wavBuffer = fs.readFileSync(outFile);
    const pcmLen = Math.max(0, wavBuffer.length - 44);
    const durationSec = Math.max(1, Math.round((pcmLen / (24000 * 2)) * 10) / 10);
    const quality = durationSec >= 10 ? 'otima' : durationSec >= 6 ? 'boa' : 'curta';
    return {
      wavBuffer,
      durationSec,
      quality,
      conditioned: true,
      mimetype: 'audio/wav',
      sampleCount: cleaned.length,
    };
  } finally {
    cleanupTempDir(tmp);
  }
}

// Split a personalized script into short greeting (e.g. "Oi João,") + reusable fixed body for -86% API cost caching
export function splitGreetingAndBody(rawText) {
  const clean = String(rawText || '').replace(/\s+/g, ' ').trim();
  if (clean.length < 56) return null;
  // Match short opening greeting (3..48 chars) ending in punctuation + space, followed by a substantial fixed body (>= 32 chars)
  const m = /^([^.!?\n,]{3,46}[,!?.])\s+(.{32,})$/.exec(clean);
  if (!m) return null;
  const greeting = m[1].trim();
  const body = m[2].trim();
  if (greeting.length < 4 || greeting.length > 48 || body.length < 32) return null;
  // Avoid splitting mid-decimal/currency like "R$ 10,00 ..."
  if (/\d,$/.test(greeting) || /R\$$/.test(greeting)) return null;
  return { greeting, body };
}

// Splice two audio buffers (greeting + cached body) with 35ms triangular crossfade (zero clicks/pops)
async function spliceAudioBuffersCrossfade(bufA, extA = '.wav', bufB, extB = '.wav') {
  const ffOk = await hasFfmpeg();
  if (!ffOk) return concatAudioBuffersWithPauses([bufA, bufB], 90);
  const tmp = makeTempDir('dsp-xfade-');
  try {
    const fileA = path.join(tmp, `a${extA || '.wav'}`);
    const fileB = path.join(tmp, `b${extB || '.wav'}`);
    const outFile = path.join(tmp, 'spliced.wav');
    fs.writeFileSync(fileA, bufA);
    fs.writeFileSync(fileB, bufB);
    const fc = '[0:a]aformat=sample_rates=24000:channel_layouts=mono,silenceremove=stop_periods=-1:stop_duration=0.06:stop_threshold=-46dB[a0];[1:a]aformat=sample_rates=24000:channel_layouts=mono,silenceremove=start_periods=1:start_duration=0.02:start_threshold=-46dB[a1];[a0][a1]acrossfade=d=0.035:c1=tri:c2=tri[out]';
    try {
      await runFfmpeg(['-y', '-i', fileA, '-i', fileB, '-filter_complex', fc, '-map', '[out]', '-c:a', 'pcm_s16le', outFile], 35000);
      if (fs.existsSync(outFile) && fs.statSync(outFile).size > 256) {
        return fs.readFileSync(outFile);
      }
    } catch {}
    return concatAudioBuffersWithPauses([bufA, bufB], 90);
  } finally {
    cleanupTempDir(tmp);
  }
}

// Concatenate multiple synthesized WAV chunks with natural human breath pauses between sentences
async function concatAudioBuffersWithPauses(buffers = [], pauseMs = 150) {
  if (!buffers.length) throw new Error('Nenhum segmento de áudio gerado.');
  if (buffers.length === 1) return buffers[0];
  const ffOk = await hasFfmpeg();
  if (!ffOk) return buffers[0];
  const tmp = makeTempDir('dsp-cat-');
  try {
    const inputs = [];
    const filterParts = [];
    const concatRefs = [];
    const pauseSec = (Math.max(40, Math.min(600, pauseMs)) / 1000).toFixed(3);
    for (let i = 0; i < buffers.length; i++) {
      const p = path.join(tmp, `part_${i}.wav`);
      fs.writeFileSync(p, buffers[i]);
      inputs.push('-i', p);
      filterParts.push(`[${i}:a]aformat=sample_rates=24000:channel_layouts=mono[a${i}]`);
      concatRefs.push(`[a${i}]`);
      if (i < buffers.length - 1) {
        filterParts.push(`anullsrc=r=24000:cl=mono:d=${pauseSec}[s${i}]`);
        concatRefs.push(`[s${i}]`);
      }
    }
    const outFile = path.join(tmp, 'merged.wav');
    const fc = `${filterParts.join(';')};${concatRefs.join('')}concat=n=${concatRefs.length}:v=0:a=1[out]`;
    await runFfmpeg(['-y', ...inputs, '-filter_complex', fc, '-map', '[out]', '-c:a', 'pcm_s16le', outFile], 40000);
    return fs.readFileSync(outFile);
  } finally {
    cleanupTempDir(tmp);
  }
}

// Humanize any TTS WAV/MP3 into realistic WhatsApp Voice Note (OGG/Opus VoIP + phone mic EQ + room tone + 64-bar waveform)
export async function humanizeAudioToWhatsAppPtt(inputBuffer, {
  inputExt = '.wav',
  micProfile = 'whatsapp_real',
  speed = 1.0,
  pitchSemitones = 0,
  applyProsody = false,
} = {}) {
  const ffOk = await hasFfmpeg();
  if (!ffOk) {
    const est = estimateWavDurationAndWaveform(inputBuffer);
    const isMp3 = inputExt === '.mp3' || (inputBuffer[0] === 0xff && (inputBuffer[1] & 0xe0) === 0xe0) || inputBuffer.subarray(0, 3).toString('ascii') === 'ID3';
    return {
      buffer: inputBuffer,
      mimetype: isMp3 ? 'audio/mpeg' : 'audio/wav',
      ext: isMp3 ? 'mp3' : 'wav',
      seconds: est.seconds,
      waveform: est.waveform,
      humanized: false,
    };
  }

  const profileKey = MIC_PROFILES[micProfile] ? micProfile : 'whatsapp_real';
  const bitrate = MIC_PROFILES[profileKey].bitrate;
  const clampedSpeed = Math.max(0.80, Math.min(1.25, Number(speed) || 1.0));
  const clampedPitch = Math.max(-4, Math.min(4, Number(pitchSemitones) || 0));

  const tmp = makeTempDir('dsp-ptt-');
  try {
    const inFile = path.join(tmp, `raw${inputExt}`);
    const pcmFile = path.join(tmp, 'norm.pcm');
    const outOgg = path.join(tmp, 'voice.ogg');
    fs.writeFileSync(inFile, inputBuffer);

    // Step 1: Build DSP chain for realistic phone recording + optional pitch/speed adjustment
    const chain = [];
    if (applyProsody && Math.abs(clampedPitch) >= 0.15) {
      const pitchFactor = Math.pow(2, clampedPitch / 12);
      const compTempo = clampedSpeed / pitchFactor;
      const safeTempo = Math.max(0.55, Math.min(1.85, compTempo));
      chain.push(`asetrate=48000*${pitchFactor.toFixed(5)}`, 'aresample=48000', `atempo=${safeTempo.toFixed(4)}`);
    } else if (applyProsody && Math.abs(clampedSpeed - 1.0) >= 0.02) {
      chain.push(`atempo=${clampedSpeed.toFixed(4)}`);
    }

    let filterComplex = '';
    if (profileKey === 'estudio') {
      const baseChain = [...chain, 'aresample=48000', 'loudnorm=I=-16:TP=-1.5:LRA=9', 'apad=pad_dur=0.12'];
      filterComplex = `[0:a]${baseChain.join(',')}[out]`;
    } else {
      const hp = profileKey === 'celular_limpo' ? 70 : profileKey === 'ambiente_movimento' ? 105 : 80;
      const lp = profileKey === 'celular_limpo' ? 11500 : profileKey === 'ambiente_movimento' ? 8400 : 10400;
      const warmthGain = profileKey === 'celular_limpo' ? 0.75 : 0.95;
      const deEssGain = profileKey === 'celular_limpo' ? -1.0 : -1.25;
      const noiseVol = profileKey === 'celular_limpo' ? 0.0005 : profileKey === 'ambiente_movimento' ? 0.0032 : 0.00095;
      const noiseColor = profileKey === 'ambiente_movimento' ? 'pink' : 'brown';
      // Organic human thumb-tap lead-in (95..165ms) & natural release tail (0.16..0.24s) — kills robotic 0.000s instant start
      const leadDelayMs = 95 + Math.floor(Math.random() * 70);
      const tailPadSec = (0.16 + Math.random() * 0.08).toFixed(2);

      // Human phone mic curve: preserve real vocal dynamics (LRA=13, gentle 1.45:1 ratio) + de-ess synthetic sibilance
      const speechSteps = [
        ...chain,
        'aresample=48000',
        `highpass=f=${hp}`,
        `lowpass=f=${lp}`,
        `equalizer=f=170:t=q:w=1.15:g=${warmthGain}`,
        `equalizer=f=4600:t=q:w=1.6:g=${deEssGain}`,
        'acompressor=threshold=-24dB:ratio=1.45:attack=24:release=220:makeup=1.06',
        'loudnorm=I=-16:TP=-1.5:LRA=13',
        `adelay=${leadDelayMs}:all=1`,
        `apad=pad_dur=${tailPadSec}`,
      ].join(',');

      filterComplex = [
        `[0:a]${speechSteps}[sp]`,
        `anoisesrc=color=${noiseColor}:r=48000:a=0.30,highpass=f=95,lowpass=f=3000,volume=${noiseVol}[rm]`,
        `[sp][rm]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95[out]`,
      ].join(';');
    }

    // Encode native WhatsApp OGG/Opus VoIP
    await runFfmpeg([
      '-y',
      '-i', inFile,
      '-filter_complex', filterComplex,
      '-map', '[out]',
      '-ac', '1',
      '-ar', '48000',
      '-c:a', 'libopus',
      '-b:a', bitrate,
      '-vbr', 'on',
      '-application', 'voip',
      '-frame_duration', '20',
      outOgg,
    ], 45000);

    // Extract 8kHz mono s16le PCM to compute exact integer seconds & genuine 64-bar WhatsApp waveform
    await runFfmpeg([
      '-y',
      '-i', outOgg,
      '-ac', '1',
      '-ar', '8000',
      '-f', 's16le',
      pcmFile,
    ], 15000);

    const oggBuffer = fs.readFileSync(outOgg);
    const pcmBuffer = fs.readFileSync(pcmFile);
    const seconds = Math.max(1, Math.round(pcmBuffer.length / (8000 * 2)));
    const waveform = computeWaveformFromPcm16(pcmBuffer);

    return {
      buffer: oggBuffer,
      mimetype: 'audio/ogg; codecs=opus',
      ext: 'ogg',
      seconds,
      waveform,
      humanized: true,
    };
  } finally {
    cleanupTempDir(tmp);
  }
}

// ---- Script Preparation, URL Extraction, Auto-Translation & Spoken Normalization ----
const URL_REGEX = /\bhttps?:\/\/[^\s<>()]+/gi;

export function extractAndStripUrls(text) {
  const raw = String(text || '').trim();
  const urls = [];
  const stripped = raw.replace(URL_REGEX, (m) => {
    const clean = m.replace(/[.,;:!?)]+$/, '');
    if (clean && !urls.includes(clean)) urls.push(clean);
    return '';
  });
  return {
    spokenWithoutUrls: stripped
      .replace(/:\s*$/, '.')
      .replace(/\s{2,}/g, ' ')
      .replace(/\s+([.,!?;:])/g, '$1')
      .trim(),
    urls,
  };
}

export function detectTextLanguage(text) {
  const s = ` ${String(text || '').toLowerCase()} `;
  if (/[ãõç]|r\$|\b(você|voce|olá|nao|não|está|tudo bem|boa tarde|boa noite|bom dia|obrigado|obrigada|pra|dúvida|duvida|simulação|simulacao|passando|chamar aqui|possa|te ajudar|seu pedido|seu pagamento)\b/i.test(s)) {
    return 'pt-BR';
  }
  if (/[¿¡ñ]|\b(hola|gracias|pendiente|puedo|ayudar|quieres|cuenta|préstamo|prestamo|pesos|spei|avísame|avisame|todavía|todavia|buenos días|buenas tardes)\b/i.test(s)) {
    return 'es-MX';
  }
  if (/\b(hello|hey|hi there|your order|payment|pending|please|let me know|check out|thanks|would you)\b/i.test(s)) {
    return 'en-US';
  }
  if (/\b(bonjour|salut|paiement|commande|merci|besoin|pouvez)\b/i.test(s)) {
    return 'fr-FR';
  }
  if (/\b(ciao|ordine|grazie|aiutare|buongiorno|buonasera|vorrei)\b/i.test(s)) {
    return 'it-IT';
  }
  if (/\b(hallo|zahlung|bestellung|danke|bitte|kann ich)\b/i.test(s)) {
    return 'de-DE';
  }
  return 'pt-BR';
}

export function resolveLangMeta(targetLang, textSample = '') {
  const clean = String(targetLang || 'auto').trim();
  if (!clean || clean === 'auto') {
    const detected = detectTextLanguage(textSample);
    return VOICE_LANGUAGES.find((l) => l.id === detected) || VOICE_LANGUAGES[1];
  }
  return VOICE_LANGUAGES.find((l) => l.id === clean) || VOICE_LANGUAGES[1];
}

function ptNumberToWords(raw) {
  const n = Math.floor(Math.abs(Number(raw)));
  if (!Number.isFinite(n) || n > 999999) return String(raw);
  if (n === 0) return 'zero';
  const units = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove'];
  const teens = ['dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
  const tens = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
  const hundreds = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
  const under1000 = (v) => {
    if (v === 0) return '';
    if (v === 100) return 'cem';
    const c = Math.floor(v / 100);
    const rem = v % 100;
    const parts = [];
    if (c > 0) parts.push(hundreds[c]);
    if (rem >= 10 && rem <= 19) {
      parts.push(teens[rem - 10]);
    } else {
      const t = Math.floor(rem / 10);
      const u = rem % 10;
      if (t > 0) parts.push(tens[t]);
      if (u > 0) parts.push(units[u]);
    }
    return parts.join(' e ');
  };
  if (n < 1000) return under1000(n);
  const th = Math.floor(n / 1000);
  const rest = n % 1000;
  const thStr = th === 1 ? 'mil' : `${under1000(th)} mil`;
  if (rest === 0) return thStr;
  const joiner = (rest < 100 || rest % 100 === 0) ? ' e ' : ' ';
  return `${thStr}${joiner}${under1000(rest)}`;
}

// Cinema Human Speech Pre-Processor: converts robotic written WhatsApp text into natural spoken cadence
export function humanizeScriptForSpeech(text, langId = 'pt-BR') {
  let s = String(text || '').trim();
  if (!s) return '';
  const isPt = !String(langId).startsWith('es') && !String(langId).startsWith('en') && !String(langId).startsWith('fr') && !String(langId).startsWith('it') && !String(langId).startsWith('de');
  if (isPt) {
    // Expand Brazilian chat abbreviations & sales/traffic terms naturally for native BR cadence
    const ptMap = [
      [/\bvc\b/gi, 'você'],
      [/\bvcs\b/gi, 'vocês'],
      [/\bpq\b/gi, 'porque'],
      [/\btbm?\b/gi, 'também'],
      [/\bmsg\b/gi, 'mensagem'],
      [/\bmsgs\b/gi, 'mensagens'],
      [/\bhj\b/gi, 'hoje'],
      [/\bqdo\b/gi, 'quando'],
      [/\btd\b/gi, 'tudo'],
      [/\bobgd?\b/gi, 'obrigado'],
      [/\bvlw\b/gi, 'valeu'],
      [/\bblz\b/gi, 'beleza'],
      [/\btmj\b/gi, 'tamo junto'],
      [/\bflw\b/gi, 'falou'],
      [/\bpfv?\b/gi, 'por favor'],
      [/\bctz\b/gi, 'certeza'],
      [/\bmds\b/gi, 'meu Deus'],
      [/\bmt[oa]?\b/gi, 'muito'],
      [/\bdps\b/gi, 'depois'],
      [/\bagr\b/gi, 'agora'],
      [/\bvdd\b/gi, 'verdade'],
      [/\bcmg\b/gi, 'comigo'],
      [/\bctg\b/gi, 'contigo'],
      [/\bq\b/gi, 'que'],
      [/\bñ\b/gi, 'não'],
      [/\bwpp\b/gi, 'uatisápi'],
      [/\bwhatsapp\b/gi, 'uatisápi'],
      [/\bcheckout\b/gi, 'xecáuti'],
      [/\bpix\b/gi, 'píquis'],
      [/\bsite\b/gi, 'sáite'],
      [/\blink\b/gi, 'linque'],
      [/\blinks\b/gi, 'linques'],
      [/\bonline\b/gi, 'onláine'],
      [/\be-?mail\b/gi, 'imêiu'],
      [/\blogin\b/gi, 'loguin'],
      [/\blead\b/gi, 'lídi'],
      [/\bleads\b/gi, 'lídis'],
      [/\bapp\b/gi, 'aplicativo'],
      [/\boff\b/gi, 'ófi'],
      [/\bok\b/gi, 'oquêi'],
      [/\bobs:\s*/gi, 'olha só, '],
      // Natural Brazilian spoken contractions (kills stiff textbook/robotic phrasing in voice notes)
      [/\bpara o\b/gi, 'pro'],
      [/\bpara a\b/gi, 'pra'],
      [/\bpara os\b/gi, 'pros'],
      [/\bpara as\b/gi, 'pras'],
      [/\bpara você\b/gi, 'pra você'],
      [/\bestou\b/gi, 'tô'],
      [/\bestava\b/gi, 'tava'],
      [/\bestá\b/gi, 'tá'],
      [/\bestão\b/gi, 'tão'],
      [/\bnão é\b/gi, 'né'],
    ];
    for (const [rx, rep] of ptMap) s = s.replace(rx, rep);
    // Insert subtle human breath commas on long unpunctuated Brazilian clauses for smooth native BR cadence
    s = s.replace(/([^,.!?…]{36,})\s+(porque|mas|então|porém|só que|e aí|quando|onde)\b/gi, '$1, $2');
    s = s.replace(/([^,.!?…]{58,})\s+(que|pra|pro|com)\b/gi, '$1, $2');
  }
  // Soften harsh written punctuation into organic human breath pauses
  s = s
    .replace(/!{2,}/g, '!')
    .replace(/\?{2,}/g, '?')
    .replace(/\s*[;:]\s+/g, ', ')
    .replace(/\s*[-–—]\s+/g, ', ')
    .replace(/\s*\(\s*([^)]{2,60})\s*\)/g, ', $1, ')
    .replace(/\s{2,}/g, ' ')
    .replace(/,\s*,+/g, ',')
    .trim();
  return s;
}

export function normalizeForSpeech(text, langId = 'pt-BR') {
  let s = humanizeScriptForSpeech(text, langId);
  if (!s) return '';

  // Remove WhatsApp markdown & decorative emojis that confuse TTS
  s = s
    .replace(/\u00a0/g, ' ')
    .replace(/[*_~`]+/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\r?\n+/g, '. ');

  const isEs = String(langId).startsWith('es');
  const isEn = String(langId).startsWith('en');

  // Currency verbalization (both leading "R$ 197,50" and translated trailing "197,50 R$")
  const fmtBrl = (whole, cents = '00') => {
    const wNum = Number(String(whole).replace(/\./g, ''));
    const c = Number(cents || 0);
    if (isEs) return c > 0 ? `${wNum} reales con ${c} centavos` : `${wNum} reales`;
    if (isEn) return c > 0 ? `${wNum} reais and ${c} cents` : `${wNum} reais`;
    const wTxt = Number.isFinite(wNum) && wNum <= 999999 ? ptNumberToWords(wNum) : String(wNum);
    const cTxt = Number.isFinite(c) && c > 0 ? ptNumberToWords(c) : '';
    const rUnit = wNum === 1 ? 'real' : 'reais';
    const cUnit = c === 1 ? 'centavo' : 'centavos';
    return c > 0 ? `${wTxt} ${rUnit} e ${cTxt} ${cUnit}` : `${wTxt} ${rUnit}`;
  };
  s = s.replace(/R\$\s*([\d.]+),(\d{2})/gi, (_m, whole, cents) => fmtBrl(whole, cents));
  s = s.replace(/([\d.]+),(\d{2})\s*R\$/gi, (_m, whole, cents) => fmtBrl(whole, cents));
  s = s.replace(/R\$\s*([\d.]+)/gi, (_m, whole) => fmtBrl(whole, '00'));
  s = s.replace(/([\d.]+)\s*R\$/gi, (_m, whole) => fmtBrl(whole, '00'));

  s = s.replace(/(?:MXN|MX\$|\$)\s*([\d,]+)\.(\d{2})\s*(?:MXN|pesos)?/gi, (_m, whole, cents) => {
    const w = whole.replace(/,/g, '');
    const c = Number(cents);
    if (isEs) return c > 0 ? `${w} pesos con ${c} centavos` : `${w} pesos`;
    if (isEn) return c > 0 ? `${w} pesos and ${c} cents` : `${w} pesos`;
    return c > 0 ? `${w} pesos e ${c} centavos` : `${w} pesos`;
  });
  s = s.replace(/US\$\s*([\d.,]+)/gi, (_m, val) => {
    const clean = val.replace(/,/g, '');
    return isEn ? `${clean} dollars` : isEs ? `${clean} dólares` : `${clean} dólares`;
  });

  // Expand common WhatsApp abbreviations, percentages, shorthand thousands & numbers cleanly
  if (String(langId).startsWith('pt')) {
    s = s
      .replace(/\b(\d+)\s*k\b/gi, (_m, n) => `${ptNumberToWords(Number(n))} mil`)
      .replace(/\b(\d+)\s*%/g, (_m, n) => `${ptNumberToWords(Number(n))} por cento`)
      .replace(/\b(\d+)\s*x\b/gi, (_m, n) => `${ptNumberToWords(Number(n))} vezes`)
      .replace(/\b(\d+)\s*min\b/gi, (_m, n) => `${ptNumberToWords(Number(n))} minutos`)
      .replace(/\b(\d+)\s*h\b/gi, (_m, n) => `${ptNumberToWords(Number(n))} horas`)
      .replace(/\b(\d+)\s*d\b/gi, (_m, n) => `${ptNumberToWords(Number(n))} dias`)
      .replace(/\b(\d{1,3}(?:\.\d{3})+|\d{1,6})\b/g, (_m, raw) => {
        const clean = Number(String(raw).replace(/\./g, ''));
        return Number.isFinite(clean) && clean <= 999999 ? ptNumberToWords(clean) : raw;
      })
      .replace(/\bvc\b/gi, 'você')
      .replace(/\bvcs\b/gi, 'vocês')
      .replace(/\bpq\b/gi, 'porque')
      .replace(/\btb\b/gi, 'também')
      .replace(/\btbm\b/gi, 'também')
      .replace(/\bmsg\b/gi, 'mensagem')
      .replace(/\bqtd\b/gi, 'quantidade')
      .replace(/\bobs\b/gi, 'observação')
      .replace(/\bpra\b/gi, 'pra')
      .replace(/\bPIX\b/g, 'píquis')
      .replace(/\bSPEI\b/g, 'Espei');
  } else if (isEs) {
    s = s
      .replace(/\bq\b/gi, 'que')
      .replace(/\bxq\b/gi, 'porque')
      .replace(/\btb\b/gi, 'también')
      .replace(/\b(\d+)\s*min\b/gi, '$1 minutos')
      .replace(/\b(\d+)\s*h\b/gi, '$1 horas')
      .replace(/\bSPEI\b/g, 'Espei');
  }

  // Clean excessive punctuation & whitespace
  s = s
    .replace(/:\s*$/, '')
    .replace(/[!]{2,}/g, '!')
    .replace(/[?]{2,}/g, '?')
    .replace(/\.{4,}/g, '...')
    .replace(/\s*\.\s*\./g, '.')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return s.slice(0, 900);
}

// Translate & regionally adapt spoken copy (uses Workspace AI if configured, otherwise free open translator)
export async function translateTextForSpeech(text, targetLangId, { aiConfig = null } = {}) {
  const clean = String(text || '').trim();
  if (!clean) return { text: '', translated: false, translator: 'none' };
  const targetMeta = VOICE_LANGUAGES.find((l) => l.id === targetLangId);
  if (!targetMeta || !targetMeta.translateCode || targetLangId === 'auto') {
    return { text: clean, translated: false, translator: 'none' };
  }

  // 1) If workspace has AI configured, use it for hyper-natural WhatsApp spoken adaptation (especially es-MX!)
  if (aiConfig && aiConfig.configured && aiConfig.apiKey) {
    try {
      const prompt = [
        `Traduza e adapte o roteiro abaixo para ${targetMeta.label} (${targetMeta.regionalHint || 'fala natural de WhatsApp'}).`,
        'Regras obrigatórias:',
        '- Preserve nomes próprios, valores numéricos e datas.',
        '- Escreva exatamente como uma pessoa falando num áudio curto de WhatsApp (natural, fluido, sem travessões nem markdown).',
        '- Retorne APENAS o texto final traduzido, sem aspas e sem explicações.',
        '',
        `Texto original: ${clean}`,
      ].join('\n');

      let translated = '';
      if (aiConfig.provider === 'gemini') {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(aiConfig.model || 'gemini-2.5-flash')}:generateContent?key=${encodeURIComponent(aiConfig.apiKey)}`;
        const r = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.35, maxOutputTokens: 420 },
          }),
          signal: AbortSignal.timeout(15000),
        });
        if (r.ok) {
          const j = await r.json();
          translated = j?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim() || '';
        }
      } else {
        const endpoint = aiConfig.baseUrl || 'https://api.groq.com/openai/v1/chat/completions';
        const r = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${aiConfig.apiKey}`,
          },
          body: JSON.stringify({
            model: aiConfig.model || 'llama-3.3-70b-versatile',
            temperature: 0.35,
            max_tokens: 420,
            messages: [
              { role: 'system', content: 'Você é um adaptador nativo de roteiros curtos para áudios de WhatsApp. Retorne apenas a fala final.' },
              { role: 'user', content: prompt },
            ],
          }),
          signal: AbortSignal.timeout(15000),
        });
        if (r.ok) {
          const j = await r.json();
          translated = String(j?.choices?.[0]?.message?.content || '').trim();
        }
      }
      translated = translated.replace(/^["'«»]+|["'«»]+$/g, '').trim();
      if (translated && translated.length >= 2) {
        return { text: translated, translated: true, translator: `ai:${aiConfig.provider}` };
      }
    } catch {}
  }

  // 2) Free zero-key translator fallback (Google free endpoint → MyMemory open API)
  const tl = targetMeta.translateCode;
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(clean)}`;
    const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (r.ok) {
      const j = await r.json();
      if (Array.isArray(j?.[0])) {
        let out = j[0].map((seg) => (Array.isArray(seg) ? seg[0] : '')).join('').trim();
        if (out) {
          if (targetLangId === 'es-MX') out = polishMexicanSpanish(out);
          return { text: out, translated: true, translator: 'free_gtx' };
        }
      }
    }
  } catch {}

  try {
    const srcGuess = detectTextLanguage(clean).slice(0, 2);
    if (srcGuess !== tl) {
      const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(clean)}&langpair=${srcGuess}|${tl}`;
      const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
      if (r.ok) {
        const j = await r.json();
        let out = String(j?.responseData?.translatedText || '').trim();
        if (out && !/MYMEMORY WARNING/i.test(out)) {
          if (targetLangId === 'es-MX') out = polishMexicanSpanish(out);
          return { text: out, translated: true, translator: 'mymemory' };
        }
      }
    }
  } catch {}

  return { text: clean, translated: false, translator: 'passthrough' };
}

function polishMexicanSpanish(s) {
  return String(s || '')
    .replace(/\bvosotros\b/gi, 'ustedes')
    .replace(/\bvale\b/gi, 'va')
    .replace(/\bmóvil\b/gi, 'celular')
    .replace(/\bordenador\b/gi, 'computadora')
    .replace(/\bcoger\b/gi, 'tomar')
    .replace(/\bvos\b/gi, 'tú');
}

// Split long spoken scripts into natural chunks (~220 chars) for stable Chatterbox cloning
function splitTextIntoSpeechChunks(text, maxChars = 225) {
  const clean = String(text || '').trim();
  if (clean.length <= maxChars) return [clean];
  const sentences = clean.split(/(?<=[.!?])\s+/).filter(Boolean);
  const chunks = [];
  let cur = '';
  for (const s of sentences) {
    if ((cur + ' ' + s).trim().length <= maxChars) {
      cur = (cur + ' ' + s).trim();
    } else {
      if (cur) chunks.push(cur);
      if (s.length <= maxChars) {
        cur = s;
      } else {
        // Split very long sentence on commas/spaces
        const parts = s.split(/(?<=,)\s+/);
        let sub = '';
        for (const p of parts) {
          if ((sub + ' ' + p).trim().length <= maxChars) sub = (sub + ' ' + p).trim();
          else {
            if (sub) chunks.push(sub);
            sub = p.slice(0, maxChars);
          }
        }
        cur = sub;
      }
    }
  }
  if (cur) chunks.push(cur);
  return chunks.slice(0, 6);
}

// ---- Provider 1: Open-Source Chatterbox Multilingual (ZeroGPU HF Spaces) ----
const gradioUploadCache = new Map(); // `${spaceId}:${sha256}` -> { path, at }

async function uploadToGradioSpace(space, wavBuffer, refHash, hfToken = '') {
  const cacheKey = `${space.id}:${refHash}`;
  const cached = gradioUploadCache.get(cacheKey);
  if (cached && Date.now() - cached.at < 15 * 60_000) {
    return cached.path;
  }
  const fd = new FormData();
  fd.append('files', new Blob([wavBuffer], { type: 'audio/wav' }), 'ref.wav');
  const headers = {};
  if (hfToken) headers.Authorization = `Bearer ${hfToken}`;
  const res = await fetch(`${space.baseUrl}/gradio_api/upload`, {
    method: 'POST',
    headers,
    body: fd,
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`Gradio upload HTTP ${res.status}`);
  const j = await res.json();
  const uploadedPath = Array.isArray(j) ? j[0] : j?.path || '';
  if (!uploadedPath) throw new Error('Gradio upload não retornou caminho do arquivo.');
  gradioUploadCache.set(cacheKey, { path: uploadedPath, at: Date.now() });
  return uploadedPath;
}

const gradioConfigCache = new Map(); // baseUrl -> { fnIndices, at }

async function getGradioFnIndex(baseUrl, apiName) {
  const cached = gradioConfigCache.get(baseUrl);
  if (cached && Date.now() - cached.at < 30 * 60_000 && cached.fnIndices[apiName] !== undefined) {
    return cached.fnIndices[apiName];
  }
  const r = await fetch(`${baseUrl}/config`, { signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`Gradio /config HTTP ${r.status}`);
  const cfg = await r.json();
  const fnIndices = {};
  (cfg.dependencies || []).forEach((d, idx) => {
    if (d?.api_name) fnIndices[d.api_name] = idx;
  });
  gradioConfigCache.set(baseUrl, { fnIndices, at: Date.now() });
  if (fnIndices[apiName] === undefined) {
    throw new Error(`Endpoint Gradio /${apiName} não encontrado em ${baseUrl}`);
  }
  return fnIndices[apiName];
}

function parseGradioQueueSse(sseText) {
  const lines = String(sseText || '').split(/\r?\n/);
  for (const line of lines) {
    if (!line.startsWith('data:')) continue;
    const raw = line.slice(5).trim();
    if (!raw) continue;
    try {
      const ev = JSON.parse(raw);
      if (ev.msg === 'process_completed') {
        if (ev.success && Array.isArray(ev.output?.data)) {
          const first = ev.output.data[0];
          if (first && (first.url || first.path)) return { ok: true, file: first };
        }
        const errTxt = ev.output?.error || ev.title || 'Falha no Space Gradio.';
        return { ok: false, error: String(errTxt) };
      }
      if (ev.msg === 'queue_full') {
        return { ok: false, error: 'Fila do Space temporariamente cheia.' };
      }
    } catch {}
  }
  return { ok: false, error: 'Resposta inesperada da fila Gradio.' };
}

async function runGradioQueueTask(baseUrl, apiName, data, { headers = {}, timeoutMs = 55000 } = {}) {
  const fnIndex = await getGradioFnIndex(baseUrl, apiName);
  const sessionHash = crypto.randomBytes(6).toString('hex');
  const joinRes = await fetch(`${baseUrl}/gradio_api/queue/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({
      data,
      event_data: null,
      fn_index: fnIndex,
      trigger_id: 1,
      session_hash: sessionHash,
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!joinRes.ok) {
    throw new Error(`Gradio join HTTP ${joinRes.status}`);
  }
  const sseHeaders = headers.Authorization ? { Authorization: headers.Authorization } : {};
  const dataRes = await fetch(`${baseUrl}/gradio_api/queue/data?session_hash=${encodeURIComponent(sessionHash)}`, {
    headers: sseHeaders,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const sseText = await dataRes.text();
  return parseGradioQueueSse(sseText);
}

async function synthesizeChunkWithChatterboxSpace(space, {
  text,
  langCode,
  refWavBuffer,
  refHash,
  exaggeration,
  temperature,
  cfgWeight,
  seed = 0,
  hfToken = '',
}) {
  const headers = {};
  if (hfToken) headers.Authorization = `Bearer ${hfToken}`;

  const uploadedPath = await uploadToGradioSpace(space, refWavBuffer, refHash, hfToken);
  const fileObj = {
    path: uploadedPath,
    url: `${space.baseUrl}/gradio_api/file=${uploadedPath}`,
    orig_name: 'ref.wav',
    mime_type: 'audio/wav',
    meta: { _type: 'gradio.FileData' },
  };
  const data = space.buildData(text, langCode, fileObj, { exaggeration, temperature, seed, cfgWeight });
  const parsed = await runGradioQueueTask(space.baseUrl, space.fnName, data, { headers, timeoutMs: 45000 });
  if (!parsed.ok) {
    gradioUploadCache.delete(`${space.id}:${refHash}`);
    throw new Error(`${space.id}: ${parsed.error}`);
  }

  const sseHeaders = hfToken ? { Authorization: `Bearer ${hfToken}` } : {};
  const audioUrl = parsed.file.url || `${space.baseUrl}/gradio_api/file=${parsed.file.path}`;
  const dlRes = await fetch(audioUrl, { headers: sseHeaders, signal: AbortSignal.timeout(25000) });
  if (!dlRes.ok) throw new Error(`Download áudio ${space.id} HTTP ${dlRes.status}`);
  const arrBuf = await dlRes.arrayBuffer();
  return Buffer.from(arrBuf);
}

async function synthesizeWithChatterbox({
  text,
  langMeta,
  refWavBuffer,
  refHash,
  exaggeration,
  temperature,
  cfgWeight,
  hfToken = '',
}) {
  const chunks = splitTextIntoSpeechChunks(text, 225);
  let lastError = '';
  for (const space of CHATTERBOX_SPACES) {
    try {
      const wavParts = [];
      for (const chunk of chunks) {
        const part = await synthesizeChunkWithChatterboxSpace(space, {
          text: chunk,
          langCode: langMeta.chatterbox || 'pt',
          refWavBuffer,
          refHash,
          exaggeration,
          temperature,
          cfgWeight,
          seed: 0,
          hfToken,
        });
        wavParts.push(part);
      }
      const merged = await concatAudioBuffersWithPauses(wavParts, 155);
      return { ok: true, buffer: merged, ext: '.wav', engine: space.id, engineLabel: space.label };
    } catch (err) {
      lastError = err?.message || String(err);
    }
  }
  return { ok: false, error: lastError || 'Spaces Chatterbox indisponíveis no momento.' };
}

// ---- Provider 1B: Free Cross-Lingual Coqui XTTS-v2 CPU Mirrors (ZERO ZeroGPU Quota!) ----
async function synthesizeWithXttsSpaces({
  text,
  langMeta,
  refWavBuffer,
  refHash = '',
  publicBaseUrl = '',
  speed = 1.0,
}) {
  const xttsLang = langMeta?.xtts || 'Portuguese';
  const clampedSpeed = Math.max(0.85, Math.min(1.15, Number(speed) || 1.0));
  const hash = refHash || crypto.createHash('sha256').update(refWavBuffer).digest('hex').slice(0, 20);

  // Prefer Gradio-local upload so HF never has to fetch our panel URL (that was causing stock demo voices).
  // Keep panel temp-ref URL only as a last-resort mirror for spaces that reject uploaded paths.
  let panelToken = '';
  let panelRefUrl = '';
  if (publicBaseUrl && /^https?:\/\//i.test(publicBaseUrl)) {
    panelToken = registerTempVoiceRef(refWavBuffer, 180_000);
    panelRefUrl = `${publicBaseUrl.replace(/\/+$/, '')}/v1/voices/temp-ref/${panelToken}.wav`;
  }

  let lastError = '';
  try {
    for (const space of XTTS_CPU_SPACES) {
      const candidates = [];
      try {
        const uploadedPath = await uploadToGradioSpace(space, refWavBuffer, hash, '');
        candidates.push(`${space.baseUrl}/gradio_api/file=${uploadedPath}`);
      } catch (upErr) {
        lastError = `${space.id}: upload local falhou (${upErr.message})`;
      }
      if (panelRefUrl) candidates.push(panelRefUrl);
      if (!candidates.length) continue;

      let spaceError = lastError;
      for (const refUrl of candidates) {
        try {
          // Dropdown is an enum. "" is rejected. null = no demo clip, only our sample.
          const payload = [
            text.slice(0, 420),
            refUrl,
            null,
            xttsLang,
            0.62,
            clampedSpeed,
            true,
            4.5,
            1,
            45,
            40,
            0.80,
            true,
            -45,
            300,
            100,
            'Native XTTS splitting',
            200,
            false,
          ];
          const parsed = await runGradioQueueTask(space.baseUrl, 'voice_clone_synthesis', payload, { timeoutMs: 90000 });
          if (!parsed.ok) throw new Error(parsed.error);
          const audioUrl = parsed.file.url || `${space.baseUrl}/gradio_api/file=${parsed.file.path}`;
          const dlRes = await fetch(audioUrl, { signal: AbortSignal.timeout(30000) });
          if (!dlRes.ok) throw new Error(`Download XTTS HTTP ${dlRes.status}`);
          const buf = Buffer.from(await dlRes.arrayBuffer());
          if (buf.length < 1024) throw new Error('XTTS retornou áudio vazio.');
          return {
            ok: true,
            buffer: buf,
            ext: audioUrl.toLowerCase().includes('.wav') ? '.wav' : '.mp3',
            engine: space.id,
            engineLabel: `${space.label}`,
          };
        } catch (err) {
          spaceError = `${space.id}: ${err?.message || String(err)}`;
          const msg = String(err?.message || '');
          const retryable = /download|reference audio|list of choices|HTTP 4/i.test(msg);
          if (!retryable) break;
        }
      }
      lastError = spaceError;
    }
    return { ok: false, error: lastError || 'Espelhos XTTS-v2 ocupados no momento.' };
  } finally {
    if (panelToken) releaseTempVoiceRef(panelToken);
  }
}

// ---- Provider 2: Free Open-Source Edge Neural TTS (Male & Female across 9+ languages, ~1s, unlimited) ----
function pickBestEdgeVoice({ presetVoiceId = '', gender = 'male', langMeta }) {
  const targetLang = langMeta?.id || 'pt-BR';
  const preset = PRESET_VOICES.find((v) => v.id === presetVoiceId || v.edgeVoice === presetVoiceId);

  if (preset) {
    // Multilingual neural voices keep their exact speaker timbre across PT, ES, EN, FR, IT, DE!
    if (preset.multilingual || preset.lang === targetLang) {
      return preset;
    }
    // Otherwise pick the matching gender in the requested target language
    const matchGender = PRESET_VOICES.find((v) => v.lang === targetLang && v.gender === preset.gender);
    if (matchGender) return matchGender;
  }

  const cleanGender = gender === 'female' ? 'female' : 'male';
  return (
    PRESET_VOICES.find((v) => v.lang === targetLang && v.gender === cleanGender) ||
    PRESET_VOICES.find((v) => v.lang === targetLang) ||
    PRESET_VOICES.find((v) => v.gender === cleanGender) ||
    PRESET_VOICES[0]
  );
}

async function synthesizeWithEdgeNeural({ text, presetVoiceId, gender, langMeta, styleMeta, speed = 1.0, pitchSemitones = 0 }) {
  const voice = pickBestEdgeVoice({ presetVoiceId, gender, langMeta });
  const baseRate = Number(styleMeta?.ratePct || 0);
  const speedDelta = Math.round(((Number(speed) || 1.0) - 1.0) * 100);
  const finalRate = Math.max(-25, Math.min(30, baseRate + speedDelta));

  // Keep Edge Neural pitch at +0Hz unless manually moved (SSML pitch shift creates robotic artifacts)
  const manualPitch = Number(pitchSemitones || 0);
  const finalPitch = Math.abs(manualPitch) >= 0.4 ? Math.max(-16, Math.min(16, Math.round(manualPitch * 4))) : 0;

  const tts = new EdgeTTS();
  const opts = { rate: `${finalRate >= 0 ? '+' : ''}${finalRate}%` };
  if (finalPitch !== 0) opts.pitch = `${finalPitch >= 0 ? '+' : ''}${finalPitch}Hz`;
  await tts.synthesize(text, voice.edgeVoice, opts);
  const buf = tts.toBuffer();
  if (!Buffer.isBuffer(buf) || buf.length < 256) {
    throw new Error('Edge Neural retornou áudio vazio.');
  }
  return {
    ok: true,
    buffer: buf,
    ext: '.mp3',
    engine: 'edge_neural',
    engineLabel: `Voz Pronta (${voice.name})`,
    voiceUsed: voice.edgeVoice,
  };
}

// ---- Provider 4B (Managed / Optional): Fish Audio Neural Cloning (S2.1 / S3 Pro) ----
async function synthesizeWithFishAudio({ apiKey, text, refWavBuffer, voiceName = 'default', model = '' }) {
  if (!apiKey) throw new Error('Chave Fish Audio não configurada.');
  const fishModel = String(model || process.env.FISH_AUDIO_MODEL || 's1').trim() || 's1';
  const refB64 = refWavBuffer ? refWavBuffer.toString('base64') : '';
  const bodyPayload = JSON.stringify({
    text,
    format: 'wav',
    normalize: true,
    references: refB64 ? [{ audio: refB64, text: '' }] : undefined,
  });
  let res = await fetch('https://api.fish.audio/v1/tts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      model: fishModel,
    },
    body: bodyPayload,
    signal: AbortSignal.timeout(40000),
  });
  if (res.status === 400 && fishModel !== 'speech-1.6') {
    res = await fetch('https://api.fish.audio/v1/tts', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        model: 'speech-1.6',
      },
      body: bodyPayload,
      signal: AbortSignal.timeout(40000),
    });
  }
  if (!res.ok) throw new Error(`Fish Audio HTTP ${res.status}: ${(await res.text()).slice(0, 160)}`);
  return {
    ok: true,
    buffer: Buffer.from(await res.arrayBuffer()),
    ext: '.wav',
    engine: 'fish_audio',
    engineLabel: `Voz Neural (${voiceName})`,
  };
}

// ---- Voice Spy Extractor: pull clean vocal reference from YouTube/Reels/TikTok/X/MP4/WhatsApp audio ----
let ytDlpCachedAvailable = null;
export async function hasYtDlp() {
  if (ytDlpCachedAvailable !== null) return ytDlpCachedAvailable;
  try {
    await execFileAsync('yt-dlp', ['--version'], { timeout: 4000 });
    ytDlpCachedAvailable = true;
  } catch {
    ytDlpCachedAvailable = false;
  }
  return ytDlpCachedAvailable;
}

function detectSpyPlatform(rawUrl = '') {
  const u = String(rawUrl || '').toLowerCase();
  if (u.includes('youtube.com') || u.includes('youtu.be')) return 'YouTube';
  if (u.includes('instagram.com')) return 'Instagram Reels';
  if (u.includes('tiktok.com')) return 'TikTok';
  if (u.includes('kwai.com')) return 'Kwai';
  if (u.includes('twitter.com') || u.includes('x.com')) return 'X / Twitter';
  if (u.includes('facebook.com') || u.includes('fb.watch')) return 'Facebook';
  if (u.includes('vimeo.com')) return 'Vimeo';
  return 'Link / Mídia';
}

// Find the cleanest high-speech-density window (12..16s) in a 24kHz mono 16-bit WAV buffer (skips intro music/silence)
function findBestSpeechWindowSec(wavBuffer, targetDurSec = 14) {
  const pcmLen = Math.max(0, (wavBuffer?.length || 0) - 44);
  const sampleRate = 24000;
  const totalSec = pcmLen / (sampleRate * 2);
  if (!Number.isFinite(totalSec) || totalSec <= targetDurSec + 2) {
    return { startSec: 0, durationSec: Math.max(2, Math.min(totalSec, targetDurSec)) };
  }
  const winSec = Math.min(targetDurSec, Math.floor(totalSec));
  const secEnergies = [];
  const totalWholeSec = Math.floor(totalSec);
  for (let s = 0; s < totalWholeSec; s++) {
    const byteStart = 44 + s * sampleRate * 2;
    let sumSq = 0;
    let count = 0;
    for (let i = byteStart; i + 1 < Math.min(wavBuffer.length, byteStart + sampleRate * 2); i += 16) {
      const v = wavBuffer.readInt16LE(i) / 32768;
      sumSq += v * v;
      count++;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    secEnergies.push(rms);
  }
  // Prefer windows with consistent speech energy (RMS 0.04..0.38) and slight preference away from first 2s (video intros)
  let bestStart = 0;
  let bestScore = -1;
  const maxStart = Math.max(0, totalWholeSec - winSec);
  for (let start = 0; start <= maxStart; start++) {
    let score = 0;
    for (let j = 0; j < winSec; j++) {
      const e = secEnergies[start + j] || 0;
      if (e >= 0.035 && e <= 0.42) score += 1.0 + Math.min(0.6, e * 2.5);
      else if (e > 0.42) score += 0.4; // loud music/clipping penalty
    }
    if (start >= 2 && start <= Math.max(3, Math.floor(totalWholeSec * 0.6))) score += 0.5;
    if (score > bestScore) {
      bestScore = score;
      bestStart = start;
    }
  }
  return { startSec: bestStart, durationSec: winSec };
}

export async function extractVoiceSpySample({
  url = '',
  buffer = null,
  filename = 'media.mp4',
  startSec = null,
  endSec = null,
  denoise = true,
  maxDurationSec = 16,
  customWorkerUrl = '',
  customWorkerKey = '',
} = {}) {
  const ffOk = await hasFfmpeg();
  if (!ffOk) throw new Error('FFmpeg não disponível no servidor para extrair a voz.');
  const tmp = makeTempDir('dsp-spy-');
  try {
    let rawMediaPath = '';
    let sourceTitle = String(filename || 'Amostra extraída').replace(/\.[a-z0-9]{2,5}$/i, '').slice(0, 64);
    let sourcePlatform = url ? detectSpyPlatform(url) : 'Arquivo Local';

    const hasManualStart = startSec !== null && startSec !== undefined && startSec !== '' && Number.isFinite(Number(startSec));
    const hasManualEnd = endSec !== null && endSec !== undefined && endSec !== '' && Number.isFinite(Number(endSec));
    const requestedStartSec = hasManualStart ? Math.max(0, Number(startSec)) : 0;
    const clampDur = Math.max(6, Math.min(28, Number(maxDurationSec) || 16));
    const isDirectMediaUrl = Boolean(url && /\.(mp4|mov|webm|mp3|ogg|wav|m4a|opus)(\?|$)/i.test(String(url).trim()));
    let streamedDirectWindow = false;

    if (url) {
      const cleanUrl = String(url).trim();
      if (!/^https?:\/\//i.test(cleanUrl)) throw new Error('Informe uma URL válida (http:// ou https://).');
      // Fast path for direct audio/video URLs (podcasts, MP3/MP4): FFmpeg streams only the needed slice even for >65MB files!
      if (isDirectMediaUrl) {
        const directWav = path.join(tmp, 'direct_stream.wav');
        const sliceStart = hasManualStart ? requestedStartSec : 0;
        const sliceDur = hasManualStart
          ? Math.max(6, Math.min(35, (hasManualEnd ? Number(endSec) - sliceStart : clampDur) + 2))
          : 120;
        try {
          await runFfmpeg([
            '-y', '-reconnect', '1', '-reconnect_streamed', '1', '-reconnect_delay_max', '3',
            '-ss', String(sliceStart), '-t', String(sliceDur),
            '-i', cleanUrl,
            '-vn', '-ac', '1', '-ar', '24000', '-c:a', 'pcm_s16le',
            directWav,
          ], 45000);
          if (fs.existsSync(directWav) && fs.statSync(directWav).size > 8000) {
            rawMediaPath = directWav;
            streamedDirectWindow = hasManualStart;
          }
        } catch {}
      }
      if (!rawMediaPath) {
        const ytOk = await hasYtDlp();
        const outTpl = path.join(tmp, 'spy_dl.%(ext)s');
        if (ytOk) {
          try {
            const { stdout } = await execFileAsync('yt-dlp', [
              '--no-playlist',
              '--max-filesize', '85M',
              '--no-warnings',
              '--print', 'after_move:filepath',
              '--print', 'title',
              '-f', 'bestaudio/best',
              '-o', outTpl,
              cleanUrl,
            ], { timeout: 55000, maxBuffer: 4 * 1024 * 1024 });
            const lines = String(stdout || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
            if (lines.length >= 2) {
              sourceTitle = lines[0].slice(0, 64);
              const candidate = lines[lines.length - 1];
              if (candidate && fs.existsSync(candidate)) rawMediaPath = candidate;
            }
            if (!rawMediaPath) {
              const files = fs.readdirSync(tmp).filter((f) => f.startsWith('spy_dl.'));
              if (files.length) rawMediaPath = path.join(tmp, files[0]);
            }
          } catch (err) {
            if (isDirectMediaUrl) {
              const r = await fetch(cleanUrl, { signal: AbortSignal.timeout(30000) });
              if (!r.ok) throw new Error(`Falha ao baixar mídia direta (HTTP ${r.status}).`);
              const ab = Buffer.from(await r.arrayBuffer());
              if (ab.length > 65 * 1024 * 1024) throw new Error('Arquivo remoto acima de 65 MB.');
              rawMediaPath = path.join(tmp, 'direct_media.bin');
              fs.writeFileSync(rawMediaPath, ab);
            } else {
              throw new Error(`Não foi possível extrair áudio deste link (${String(err?.stderr || err?.message || err).slice(0, 140)}). Se o vídeo for privado/Instagram restrito, baixe o .mp4 e suba direto abaixo.`);
            }
          }
        } else {
          // Direct URL download fallback when yt-dlp isn't installed
          const r = await fetch(cleanUrl, { signal: AbortSignal.timeout(30000) });
          if (!r.ok) throw new Error(`yt-dlp indisponível neste host e download direto falhou (HTTP ${r.status}). Suba o vídeo .mp4 ou áudio direto.`);
          const ct = String(r.headers.get('content-type') || '');
          if (ct.includes('text/html')) {
            throw new Error('Link de rede social requer yt-dlp ativo na VPS (ou suba o arquivo .mp4/.ogg direto).');
          }
          const ab = Buffer.from(await r.arrayBuffer());
          if (ab.length > 65 * 1024 * 1024) throw new Error('Mídia acima de 65 MB.');
          rawMediaPath = path.join(tmp, 'direct_media.bin');
          fs.writeFileSync(rawMediaPath, ab);
        }
      }
    } else if (Buffer.isBuffer(buffer) && buffer.length > 256) {
      const extMatch = /\.[a-z0-9]{2,5}$/i.exec(String(filename || ''));
      const safeExt = extMatch ? extMatch[0].toLowerCase() : '.mp4';
      rawMediaPath = path.join(tmp, `upload${safeExt}`);
      fs.writeFileSync(rawMediaPath, buffer);
    } else {
      throw new Error('Envie um link de vídeo/áudio ou suba um arquivo (.mp4, .mov, .mp3, .ogg, .wav).');
    }

    if (!rawMediaPath || !fs.existsSync(rawMediaPath)) {
      throw new Error('Nenhum arquivo de áudio foi extraído (arquivo pode exceder o limite ou estar bloqueado na origem).');
    }

    // Step 1: Extract working 24kHz mono WAV (supports manual startSec > 120s cleanly!)
    const fullWavPath = path.join(tmp, 'full.wav');
    const preSeekSec = (!streamedDirectWindow && hasManualStart && requestedStartSec > 0) ? requestedStartSec : 0;
    const decodeLimitSec = (streamedDirectWindow || preSeekSec > 0) ? Math.max(clampDur + 6, 35) : 120;
    const ffInArgs = preSeekSec > 0 ? ['-y', '-ss', String(preSeekSec), '-i', rawMediaPath] : ['-y', '-i', rawMediaPath];
    await runFfmpeg([
      ...ffInArgs,
      '-vn', '-t', String(decodeLimitSec),
      '-ac', '1', '-ar', '24000', '-c:a', 'pcm_s16le',
      fullWavPath,
    ], 45000);
    const fullWavBuf = fs.readFileSync(fullWavPath);
    const totalDurSec = Math.max(1, Math.round(((fullWavBuf.length - 44) / (24000 * 2)) * 10) / 10);

    // Step 2: Determine window (manual start/end OR automatic best speech window)
    let winStart = 0;
    let winDur = Math.min(totalDurSec, clampDur);
    if (hasManualStart || hasManualEnd) {
      const effectiveOffset = (streamedDirectWindow || preSeekSec > 0) ? 0 : requestedStartSec;
      winStart = Math.max(0, Math.min(Math.max(0, totalDurSec - 3), effectiveOffset));
      const desiredDur = hasManualEnd ? (Number(endSec) - requestedStartSec) : clampDur;
      winDur = Math.max(4, Math.min(28, desiredDur));
    } else {
      const auto = findBestSpeechWindowSec(fullWavBuf, clampDur);
      winStart = auto.startSec;
      winDur = auto.durationSec;
    }

    // Step 3: Trim window + Studio Vocal Cleaning (optional AI Demucs on connected GPU worker!)
    const segRawPath = path.join(tmp, 'seg_raw.wav');
    await runFfmpeg([
      '-y', '-ss', String(winStart), '-t', String(winDur),
      '-i', fullWavPath,
      '-ac', '1', '-ar', '24000', '-c:a', 'pcm_s16le',
      segRawPath,
    ], 30000);

    let vocalSourcePath = segRawPath;
    let vocalEngineUsed = 'ffmpeg_studio';

    // If our Cinema GPU Worker is online and denoise is requested, isolate pure vocals via Demucs!
    if (denoise && customWorkerUrl && /^https?:\/\//i.test(customWorkerUrl)) {
      try {
        const isoUrl = customWorkerUrl.replace(/\/(tts|v1\/audio\/speech)\/?$/i, '') + '/isolate-vocals';
        const fd = new FormData();
        fd.append('audio', new Blob([fs.readFileSync(segRawPath)], { type: 'audio/wav' }), 'clip.wav');
        const headers = {};
        if (customWorkerKey) headers.Authorization = `Bearer ${customWorkerKey}`;
        const isoRes = await fetch(isoUrl, { method: 'POST', headers, body: fd, signal: AbortSignal.timeout(55000) });
        if (isoRes.ok) {
          const isoBuf = Buffer.from(await isoRes.arrayBuffer());
          if (isoBuf.length > 2048) {
            const isoPath = path.join(tmp, 'vocals_demucs.wav');
            fs.writeFileSync(isoPath, isoBuf);
            vocalSourcePath = isoPath;
            vocalEngineUsed = 'demucs_ai_gpu';
          }
        }
      } catch {}
    }

    // Final Studio Conditioning for Cinema Zero-Shot Cloning (24kHz mono PCM, clean dynamic range, trimmed dead air)
    const cleanPath = path.join(tmp, 'clean_ref.wav');
    const studioFilters = denoise
      ? [
          'highpass=f=80',
          'lowpass=f=11000',
          'afftdn=nf=-24:tn=1',
          'silenceremove=start_periods=1:start_duration=0.06:start_threshold=-46dB:detection=peak',
          'areverse',
          'silenceremove=start_periods=1:start_duration=0.06:start_threshold=-46dB:detection=peak',
          'areverse',
          'loudnorm=I=-18:TP=-2:LRA=11',
        ].join(',')
      : 'highpass=f=70,lowpass=f=12000,loudnorm=I=-18:TP=-2:LRA=11';

    try {
      await runFfmpeg([
        '-y', '-i', vocalSourcePath,
        '-af', studioFilters,
        '-ac', '1', '-ar', '24000', '-c:a', 'pcm_s16le',
        cleanPath,
      ], 35000);
      if (!fs.existsSync(cleanPath) || fs.statSync(cleanPath).size < 48044) throw new Error('short');
    } catch {
      await runFfmpeg([
        '-y', '-i', vocalSourcePath,
        '-af', 'highpass=f=70,lowpass=f=12000,loudnorm=I=-18:TP=-2:LRA=11',
        '-ac', '1', '-ar', '24000', '-c:a', 'pcm_s16le',
        cleanPath,
      ], 35000);
    }

    const wavBuffer = fs.readFileSync(cleanPath);
    const durationSec = Math.max(1, Math.round(((wavBuffer.length - 44) / (24000 * 2)) * 10) / 10);
    const quality = durationSec >= 11 ? 'otima' : durationSec >= 6 ? 'boa' : 'curta';
    const est = estimateWavDurationAndWaveform(wavBuffer);

    return {
      wavBuffer,
      durationSec,
      totalSourceSec: totalDurSec,
      startSecUsed: Math.round(winStart * 10) / 10,
      quality,
      vocalCleaned: Boolean(denoise),
      vocalEngine: vocalEngineUsed,
      sourceTitle,
      sourcePlatform,
      mimetype: 'audio/wav',
      waveform: est.waveform,
    };
  } finally {
    cleanupTempDir(tmp);
  }
}

// ---- Provider 3: Custom Self-Hosted Open-Source Server (Kaggle 2xT4 / Colab / Local PC F5-TTS PT-BR + Chatterbox) ----
async function synthesizeWithSelfHosted({ customUrl, customApiKey, customModel, text, langMeta, refWavBuffer, voiceName = 'default', exaggeration = 0.48, cfgWeight = 0.28, temperature = 0.70, speed = 1.0, styleId = 'natural' }) {
  const url = String(customUrl || '').trim();
  if (!/^https?:\/\//i.test(url)) throw new Error('URL do servidor próprio de voz inválida.');

  const headers = {};
  if (customApiKey) headers.Authorization = `Bearer ${customApiKey}`;

  // If OpenAI-compatible /v1/audio/speech endpoint
  if (/\/audio\/speech/i.test(url)) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: customModel || 'tts-1',
        voice: voiceName || 'alloy',
        input: text,
        response_format: 'wav',
        language: langMeta?.chatterbox || 'pt',
        reference_audio_base64: refWavBuffer ? refWavBuffer.toString('base64') : undefined,
      }),
      signal: AbortSignal.timeout(45000),
    });
    if (!res.ok) throw new Error(`Self-hosted TTS HTTP ${res.status}: ${(await res.text()).slice(0, 160)}`);
    const ct = String(res.headers.get('content-type') || '');
    return {
      ok: true,
      buffer: Buffer.from(await res.arrayBuffer()),
      ext: ct.includes('mpeg') ? '.mp3' : ct.includes('ogg') ? '.ogg' : '.wav',
      engine: 'self_hosted',
      engineLabel: 'Servidor Próprio / Colab',
    };
  }

  // Generic multipart voice-cloning server (Cinema v2: F5-TTS PT-BR + Chatterbox FastAPI)
  try {
    const healthUrl = `${new URL(url).origin}/health`;
    const hr = await fetch(healthUrl, { signal: AbortSignal.timeout(3500) });
    if (!hr.ok || hr.status >= 400) {
      throw new Error(`HTTP ${hr.status}`);
    }
  } catch {
    throw new Error('Worker GPU offline no preflight /health');
  }
  const fd = new FormData();
  fd.append('text', text);
  fd.append('language', langMeta?.chatterbox || 'pt');
  fd.append('exaggeration', String(exaggeration));
  fd.append('cfg_weight', String(cfgWeight));
  fd.append('temperature', String(temperature));
  fd.append('speed', String(speed));
  fd.append('style', String(styleId || 'natural'));
  if (customModel) fd.append('model', String(customModel));
  if (refWavBuffer) {
    fd.append('reference_audio', new Blob([refWavBuffer], { type: 'audio/wav' }), 'ref.wav');
  }
  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: fd,
    signal: AbortSignal.timeout(120000),
  });
  if (!res.ok) throw new Error(`Self-hosted Clone HTTP ${res.status}: ${(await res.text()).slice(0, 160)}`);
  const ct = String(res.headers.get('content-type') || '');
  const workerEng = String(res.headers.get('x-voice-engine') || '').trim();
  return {
    ok: true,
    buffer: Buffer.from(await res.arrayBuffer()),
    ext: ct.includes('mpeg') ? '.mp3' : ct.includes('ogg') ? '.ogg' : '.wav',
    engine: 'self_hosted',
    engineLabel: workerEng || 'Servidor Próprio / Colab',
  };
}

// ---- Direct Speech-to-Speech (Voice Conversion via Seed-VC on Cinema GPU Worker) ----
export async function convertSpeechToVoiceProfile({
  sourceBuffer,
  inputExt = '.webm',
  voiceProfile,
  micProfile = 'estudio',
  engineConfig = {},
  dataDir = '',
  diffusionSteps = 30,
  cfgRate = 0.72,
}) {
  const startedAt = Date.now();
  const baseCustomUrl = String(engineConfig?.customUrl || '').trim();
  if (!/^https?:\/\//i.test(baseCustomUrl)) {
    throw new Error('Worker GPU Cinema (Seed-VC) não configurado para Voz-para-Voz direto.');
  }
  if (!voiceProfile?.buffer || !Buffer.isBuffer(voiceProfile.buffer) || voiceProfile.buffer.length < 400) {
    throw new Error('Amostra da voz clonada indisponível no cofre.');
  }
  if (!sourceBuffer || !Buffer.isBuffer(sourceBuffer) || sourceBuffer.length < 250) {
    throw new Error('Áudio gravado vazio ou muito curto.');
  }

  const vcUrl = baseCustomUrl.replace(/\/tts\/?$/i, '/vc').replace(/\/v1\/audio\/speech\/?$/i, '/vc');
  if (!/\/vc$/i.test(vcUrl)) {
    throw new Error('Endpoint /vc indisponível nesta URL de motor.');
  }

  const headers = {};
  if (engineConfig?.customApiKey) headers.Authorization = `Bearer ${engineConfig.customApiKey}`;

  const refWavBuffer = decryptVoiceBuffer(voiceProfile.buffer, dataDir);
  if (!refWavBuffer || refWavBuffer.length < 400) {
    throw new Error('Falha ao descriptografar amostra da voz clonada no cofre.');
  }

  const safeExt = String(inputExt || '.webm').startsWith('.') ? inputExt : `.${inputExt}`;
  const fd = new FormData();
  fd.append('source_audio', new Blob([sourceBuffer], { type: 'application/octet-stream' }), `source${safeExt}`);
  fd.append('reference_audio', new Blob([refWavBuffer], { type: 'audio/wav' }), 'ref.wav');
  fd.append('diffusion_steps', String(Math.max(16, Math.min(45, Number(diffusionSteps || 28)))));
  fd.append('cfg_rate', String(Math.max(0.4, Math.min(0.95, Number(cfgRate || 0.72)))));

  const res = await fetch(vcUrl, {
    method: 'POST',
    headers,
    body: fd,
    signal: AbortSignal.timeout(90000),
  });
  if (!res.ok) {
    throw new Error(`Seed-VC /vc HTTP ${res.status}: ${(await res.text()).slice(0, 180)}`);
  }
  const wavBuf = Buffer.from(await res.arrayBuffer());
  if (wavBuf.length < 1000) {
    throw new Error('Seed-VC retornou áudio vazio.');
  }
  const workerEng = String(res.headers.get('x-voice-engine') || '').trim();
  const pttCond = await humanizeAudioToWhatsAppPtt(wavBuf, {
    inputExt: '.wav',
    micProfile: MIC_PROFILES[micProfile] ? micProfile : (voiceProfile.micProfile || engineConfig?.defaultMicProfile || 'estudio'),
  });
  return {
    ok: true,
    buffer: pttCond.buffer,
    mimetype: pttCond.mimetype || 'audio/ogg; codecs=opus',
    ext: pttCond.ext || 'ogg',
    seconds: pttCond.seconds || 0,
    waveform: pttCond.waveform || null,
    humanized: Boolean(pttCond.humanized),
    voiceName: voiceProfile.name || 'Voz Clonada',
    engine: 'seed_vc_direct',
    engineLabel: workerEng || 'Seed-VC Voz-para-Voz Direto (GPU T4)',
    cloned: true,
    isFallback: false,
    cached: false,
    latencyMs: Date.now() - startedAt,
  };
}

// ---- Provider 4 (Optional Upgrade): ElevenLabs ----
async function synthesizeWithElevenLabs({ apiKey, externalVoiceId, text, styleMeta }) {
  if (!apiKey) throw new Error('Chave ElevenLabs não configurada.');
  const vid = externalVoiceId || '21m00Tcm4TlvDq8ikWAM';
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(vid)}`, {
    method: 'POST',
    headers: {
      'xi-api-key': apiKey,
      'Content-Type': 'application/json',
      Accept: 'audio/mpeg',
    },
    body: JSON.stringify({
      text,
      model_id: 'eleven_multilingual_v2',
      voice_settings: {
        stability: styleMeta?.id === 'calmo' ? 0.62 : 0.42,
        similarity_boost: 0.82,
        style: Math.min(1, Number(styleMeta?.exaggeration || 0.45)),
        use_speaker_boost: true,
      },
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`ElevenLabs HTTP ${res.status}: ${(await res.text()).slice(0, 160)}`);
  return {
    ok: true,
    buffer: Buffer.from(await res.arrayBuffer()),
    ext: '.mp3',
    engine: 'elevenlabs',
    engineLabel: 'ElevenLabs Multilingual v2',
  };
}

// ---- Disk Synthesis Cache (instant reuse for identical voice+copy, unique per personalized lead) ----
function pruneCacheDir(cacheDir, maxFiles = 140) {
  try {
    if (!fs.existsSync(cacheDir)) return;
    const files = fs.readdirSync(cacheDir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => {
        const full = path.join(cacheDir, f);
        try { return { f, full, mtime: fs.statSync(full).mtimeMs }; } catch { return null; }
      })
      .filter(Boolean)
      .sort((a, b) => b.mtime - a.mtime);

    const cutoff = Date.now() - 48 * 3600_000;
    files.forEach((entry, idx) => {
      if (idx >= maxFiles || entry.mtime < cutoff) {
        const base = entry.f.replace(/\.json$/, '');
        for (const ext of ['.json', '.ogg', '.mp3', '.wav']) {
          try { fs.rmSync(path.join(cacheDir, base + ext), { force: true }); } catch {}
        }
      }
    });
  } catch {}
}

// ---- Main Orchestrator: Synthesize Personalized Humanized WhatsApp Audio ----
export async function synthesizeVoiceMessage({
  text,
  voiceId = 'edge:pt-BR-AntonioNeural',
  voiceProfile = null, // resolved DB cloned voice profile (with encrypted buffer)
  targetLang = 'auto',
  style = 'natural',
  micProfile = 'whatsapp_real',
  autoTranslate = false,
  speed = 1.0,
  pitchSemitones = 0,
  exaggeration = null,
  deliveryMode = 'audio_plus_links',
  engineConfig = DEFAULT_VOICE_ENGINE_CONFIG,
  aiConfig = null,
  dataDir,
  publicBaseUrl = '',
  allowNeuralFallback = undefined,
  skipCache = false,
}) {
  const t0 = Date.now();
  const rawInput = String(text || '').trim();
  if (!rawInput) throw new Error('Informe o texto/roteiro para gerar o áudio.');

  const { spokenWithoutUrls, urls } = extractAndStripUrls(rawInput);
  const workingText = spokenWithoutUrls || rawInput;
  const langMeta = resolveLangMeta(targetLang, workingText);
  const styleMeta = VOICE_STYLES[style] || VOICE_STYLES.natural;
  const isCloned = Boolean(voiceProfile && voiceProfile.id);
  // Cloned voices keep timbre better with a gentler mic curve; stock presets can stay "WhatsApp Real"
  const requestedMic = MIC_PROFILES[micProfile] ? micProfile : (engineConfig?.defaultMicProfile || 'celular_limpo');
  const effMic = isCloned && requestedMic === 'whatsapp_real' ? 'celular_limpo' : requestedMic;
  const effSpeed = Math.max(0.80, Math.min(1.25, Number(speed || styleMeta.tempo || 1.0)));
  const effPitch = Math.max(-4, Math.min(4, Number(pitchSemitones ?? 0)));
  const effExag = exaggeration !== null && exaggeration !== undefined && exaggeration !== ''
    ? Math.max(0.15, Math.min(1.2, Number(exaggeration)))
    : styleMeta.exaggeration;

  // Companion text logic (keeps links out of spoken audio and delivers them cleanly right after PTT!)
  let companionText = '';
  if (deliveryMode === 'audio_plus_text') {
    companionText = rawInput;
  } else if (deliveryMode === 'audio_plus_links' && urls.length) {
    companionText = urls.join('\n');
  }

  // Step 1: Optional cross-lingual translation/localization
  let spokenDraft = workingText;
  let translated = false;
  let translator = 'none';
  if (autoTranslate && targetLang && targetLang !== 'auto') {
    const srcGuess = detectTextLanguage(workingText);
    const sameBase = srcGuess.slice(0, 2) === langMeta.id.slice(0, 2) && !(srcGuess === 'es-ES' && langMeta.id === 'es-MX');
    if (!sameBase) {
      const tr = await translateTextForSpeech(workingText, langMeta.id, { aiConfig });
      spokenDraft = tr.text || workingText;
      translated = tr.translated;
      translator = tr.translator;
    }
  }

  // Step 2: Normalize numbers, currencies & abbreviations for clean speech
  const spokenScript = normalizeForSpeech(spokenDraft, langMeta.id);
  if (!spokenScript) throw new Error('Roteiro ficou vazio após remover links/símbolos.');

  // Cache lookup (v2 key + NEVER serve stale edge_fallback for a cloned voice!)
  const cacheDir = path.join(dataDir, 'voice-cache');
  const refFingerprint = voiceProfile?.audioHash || voiceId;
  const cacheHash = crypto
    .createHash('sha256')
    .update(JSON.stringify({
      v: 3, // bump: clone-first chain + no silent Edge fallback + gentler mic
      refFingerprint,
      spokenScript,
      lang: langMeta.id,
      style: styleMeta.id,
      mic: effMic,
      speed: effSpeed,
      pitch: effPitch,
      exag: effExag,
      mode: engineConfig?.engineMode || 'auto_opensource',
      cloned: isCloned,
    }))
    .digest('hex')
    .slice(0, 28);

  if (!skipCache) {
    const metaPath = path.join(cacheDir, `${cacheHash}.json`);
    if (fs.existsSync(metaPath)) {
      try {
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
        const isStaleFallback = isCloned && (meta.engine === 'edge_fallback' || !meta.cloned);
        const audioPath = path.join(cacheDir, `${cacheHash}.${meta.ext || 'ogg'}`);
        if (!isStaleFallback && fs.existsSync(audioPath)) {
          return {
            ...meta,
            buffer: fs.readFileSync(audioPath),
            waveform: meta.waveformBase64 ? new Uint8Array(Buffer.from(meta.waveformBase64, 'base64')) : undefined,
            companionText,
            extractedUrls: urls,
            cached: true,
            latencyMs: Date.now() - t0,
          };
        }
      } catch {}
    }
  }

  // Step 3: Synthesize raw audio via open-source engine chain
  const mode = String(engineConfig?.engineMode || 'auto_opensource');
  let synth = null;
  const cloneErrors = [];
  let fallbackNote = '';
  let splitCached = false;

  if (isCloned) {
    const refWavBuffer = decryptVoiceBuffer(voiceProfile.buffer, dataDir);
    const refHash = voiceProfile.audioHash || crypto.createHash('sha256').update(refWavBuffer).digest('hex').slice(0, 20);
    const hfToken = String(engineConfig?.hfToken || '').trim();

    const synthesizeClonedRaw = async (segmentText, errBucket) => {
      let out = null;
      // 1) Custom Self-Hosted / Free Google Colab T4 GPU first if configured
      if ((mode === 'self_hosted' || (mode === 'auto_opensource' && engineConfig?.customUrl)) && engineConfig?.customUrl) {
        try {
          out = await synthesizeWithSelfHosted({
            customUrl: engineConfig.customUrl,
            customApiKey: engineConfig.customApiKey,
            customModel: engineConfig.customModel,
            text: segmentText,
            langMeta,
            refWavBuffer,
            voiceName: voiceProfile.name,
            exaggeration: effExag,
            cfgWeight: 0.28,
            temperature: Number(styleMeta?.temperature || 0.70),
            speed: effSpeed,
            styleId: styleMeta?.id || 'natural',
          });
        } catch (err) {
          errBucket.push(`Self-hosted: ${err.message}`);
        }
      }

      // 2) ElevenLabs if explicitly configured & selected
      if (!out && mode === 'elevenlabs' && engineConfig?.elevenLabsKey && voiceProfile.externalVoiceId) {
        try {
          out = await synthesizeWithElevenLabs({
            apiKey: engineConfig.elevenLabsKey,
            externalVoiceId: voiceProfile.externalVoiceId,
            text: segmentText,
            styleMeta,
          });
        } catch (err) {
          errBucket.push(`ElevenLabs: ${err.message}`);
        }
      }

      // 3) Fish Audio S1 if explicitly configured or key available
      if (!out && (mode === 'fish_audio' || (mode === 'auto_opensource' && engineConfig?.fishAudioKey)) && engineConfig?.fishAudioKey) {
        try {
          out = await synthesizeWithFishAudio({
            apiKey: engineConfig.fishAudioKey,
            text: segmentText,
            refWavBuffer,
            voiceName: voiceProfile.name,
          });
        } catch (err) {
          errBucket.push(`Fish Audio: ${err.message}`);
        }
      }

      // 4) Chatterbox Multilingual (direct Gradio upload = real clone timbre)
      if (!out && mode !== 'edge_neural' && mode !== 'xtts_free' && mode !== 'self_hosted' && (mode === 'auto_opensource' || mode === 'chatterbox_hf')) {
        const cb = await synthesizeWithChatterbox({
          text: segmentText,
          langMeta,
          refWavBuffer,
          refHash,
          exaggeration: Math.min(0.75, Math.max(0.25, effExag)),
          temperature: Math.min(0.75, Number(styleMeta.temperature || 0.7)),
          cfgWeight: Math.max(0.35, Number(styleMeta.cfgWeight || 0.5)),
          hfToken,
        });
        if (cb.ok) {
          out = cb;
        } else {
          errBucket.push(`Chatterbox: ${cb.error}`);
        }
      }

      // 5) Free Cross-Lingual Coqui XTTS-v2
      if (!out && (mode === 'auto_opensource' || mode === 'xtts_free' || mode === 'chatterbox_hf')) {
        const xtts = await synthesizeWithXttsSpaces({
          text: segmentText,
          langMeta,
          refWavBuffer,
          refHash,
          publicBaseUrl,
          speed: effSpeed,
        });
        if (xtts.ok) {
          out = xtts;
        } else {
          errBucket.push(`XTTS-v2: ${xtts.error}`);
        }
      }
      return out;
    };

    // Split-Segment Caching (-86% API cost on metered APIs):
    // On FREE self-hosted Cinema GPU, generate ONE single continuous take for natural breathing & unbroken prosody!
    const useSplitCache = !skipCache && mode !== 'self_hosted' && !(mode === 'auto_opensource' && engineConfig?.customUrl);
    const splitParts = useSplitCache ? splitGreetingAndBody(spokenScript) : null;
    if (splitParts && await hasFfmpeg()) {
      const bodyHash = crypto
        .createHash('sha256')
        .update(JSON.stringify({
          v: 1,
          kind: 'body_seg',
          refFingerprint,
          body: splitParts.body,
          lang: langMeta.id,
          style: styleMeta.id,
          speed: effSpeed,
          exag: effExag,
          mode,
        }))
        .digest('hex')
        .slice(0, 26);
      const bodyMetaPath = path.join(cacheDir, `seg_${bodyHash}.json`);
      const bodyBinPath = path.join(cacheDir, `seg_${bodyHash}.bin`);
      let bodySynth = null;
      if (fs.existsSync(bodyMetaPath) && fs.existsSync(bodyBinPath)) {
        try {
          const bMeta = JSON.parse(fs.readFileSync(bodyMetaPath, 'utf8'));
          const bBuf = fs.readFileSync(bodyBinPath);
          if (bBuf.length > 512) {
            bodySynth = { buffer: bBuf, ext: bMeta.ext || '.wav', engine: bMeta.engine || 'split_cache', engineLabel: bMeta.engineLabel || 'Voz Clonada (Split Cache)' };
            splitCached = true;
          }
        } catch {}
      }
      const greetErrors = [];
      const greetSynth = await synthesizeClonedRaw(splitParts.greeting, greetErrors);
      if (greetSynth && !bodySynth) {
        bodySynth = await synthesizeClonedRaw(splitParts.body, cloneErrors);
        if (bodySynth) {
          try {
            fs.mkdirSync(cacheDir, { recursive: true });
            fs.writeFileSync(bodyBinPath, bodySynth.buffer);
            fs.writeFileSync(bodyMetaPath, JSON.stringify({
              ext: bodySynth.ext || '.wav',
              engine: bodySynth.engine,
              engineLabel: bodySynth.engineLabel,
              savedAt: new Date().toISOString(),
            }), 'utf8');
            pruneCacheDir(cacheDir, 180);
          } catch {}
        }
      }
      if (greetSynth && bodySynth) {
        const splicedWav = await spliceAudioBuffersCrossfade(
          greetSynth.buffer,
          greetSynth.ext || '.wav',
          bodySynth.buffer,
          bodySynth.ext || '.wav'
        );
        synth = {
          ok: true,
          buffer: splicedWav,
          ext: '.wav',
          engine: greetSynth.engine,
          engineLabel: splitCached ? `${greetSynth.engineLabel} · Split-Cache` : greetSynth.engineLabel,
        };
      } else if (greetErrors.length) {
        cloneErrors.push(...greetErrors);
      }
    }

    if (!synth) {
      synth = await synthesizeClonedRaw(spokenScript, cloneErrors);
    }

    fallbackNote = cloneErrors.join(' · ');

    // Strict clone protection: NEVER silently swap to a stock Edge voice unless allowNeuralFallback / fallbackToNeural is ON
    const canFallback = allowNeuralFallback !== undefined
      ? Boolean(allowNeuralFallback)
      : Boolean(engineConfig?.fallbackToNeural);

    if (!synth) {
      if (!canFallback) {
        const isManagedClient = Boolean(engineConfig?.hideInternalErrors);
        throw new Error(
          isManagedClient
            ? `Sua voz clonada "${voiceProfile.name}" está temporariamente indisponível no momento. Tente novamente em instantes ou ative o fallback para voz neural pronta.`
            : `Sua voz clonada "${voiceProfile.name}" não pôde ser sintetizada agora (${fallbackNote || 'motores ocupados'}). Configure a chave Fish Audio / servidor de voz nas Configurações de Voz do Admin ou tente novamente em alguns minutos.`
        );
      }
      synth = await synthesizeWithEdgeNeural({
        text: spokenScript,
        presetVoiceId: '',
        gender: voiceProfile.gender || 'male',
        langMeta,
        styleMeta,
        speed: effSpeed,
        pitchSemitones: effPitch,
      });
      synth.engine = 'edge_fallback';
      synth.engineLabel = `${synth.engineLabel} (fallback — NÃO é a voz clonada)`;
    }
  } else {
    // Preset voice (Edge Neural open-source protocol — instant & unlimited)
    synth = await synthesizeWithEdgeNeural({
      text: spokenScript,
      presetVoiceId: voiceId,
      gender: 'male',
      langMeta,
      styleMeta,
      speed: effSpeed,
      pitchSemitones: effPitch,
    });
  }

  // Step 4: Humanize into native WhatsApp PTT (clean broadcast loudnorm + mobile mic bandwidth + real 64-bar waveform)
  const applyFfmpegProsody = synth.engine !== 'edge_neural' && synth.engine !== 'edge_fallback' && !String(synth.engine).startsWith('xtts_');
  const ptt = await humanizeAudioToWhatsAppPtt(synth.buffer, {
    inputExt: synth.ext || '.wav',
    micProfile: effMic,
    speed: effSpeed,
    pitchSemitones: effPitch,
    applyProsody: applyFfmpegProsody,
  });

  const isActualClone = isCloned && synth.engine !== 'edge_fallback';
  const resultMeta = {
    voiceId,
    voiceName: isCloned ? voiceProfile.name : (PRESET_VOICES.find((v) => v.id === voiceId)?.name || voiceId),
    cloned: isActualClone,
    isFallback: isCloned && synth.engine === 'edge_fallback',
    engine: synth.engine,
    engineLabel: synth.engineLabel,
    fallbackNote: isActualClone ? '' : fallbackNote,
    lang: langMeta.id,
    langLabel: langMeta.label,
    style: styleMeta.id,
    micProfile: effMic,
    translated,
    translator,
    spokenScript,
    mimetype: ptt.mimetype,
    ext: ptt.ext,
    seconds: ptt.seconds,
    sizeBytes: ptt.buffer.length,
    humanized: ptt.humanized,
    splitCached,
    waveformBase64: ptt.waveform ? Buffer.from(ptt.waveform).toString('base64') : '',
  };

  // Persist to disk cache ONLY if NOT a fallback substitution for a cloned voice
  if (!(isCloned && synth.engine === 'edge_fallback')) {
    try {
      fs.mkdirSync(cacheDir, { recursive: true });
      fs.writeFileSync(path.join(cacheDir, `${cacheHash}.${ptt.ext}`), ptt.buffer);
      fs.writeFileSync(path.join(cacheDir, `${cacheHash}.json`), JSON.stringify(resultMeta), 'utf8');
      pruneCacheDir(cacheDir, 140);
    } catch {}
  }

  return {
    ...resultMeta,
    buffer: ptt.buffer,
    waveform: ptt.waveform,
    companionText,
    extractedUrls: urls,
    cached: false,
    latencyMs: Date.now() - t0,
  };
}

// Ready-to-upload Cinema GPU Notebook (supports BOTH Kaggle 2xT4 30h/week FREE NO CARD & Google Colab T4)
// Includes Chatterbox Multilingual + F5-TTS PT-BR + Demucs Vocal Cleaner + Auto-Registration Heartbeat into Dispatch!
export function buildCinemaGpuNotebookJson({ platform = 'kaggle', panelUrl = 'https://dispatchbrazil.sbs' } = {}) {
  const cleanPanel = String(panelUrl || 'https://dispatchbrazil.sbs').replace(/\/+$/, '');
  const isKaggle = platform === 'kaggle';
  const nbName = isKaggle ? 'Dispatch-Cinema-Voice-Kaggle-2xT4-Gratis.ipynb' : 'Dispatch-Cinema-Voice-Colab-T4-Gratis.ipynb';
  const setupNote = isKaggle
    ? [
        '# Dispatch Cinema Voice Engine — Kaggle 2x Tesla T4 (30h/semana GRÁTIS · SEM CARTÃO)\n',
        '1. Abra **[kaggle.com/code](https://www.kaggle.com/code)** → **New Notebook** → **File → Import Notebook** e suba este arquivo.\n',
        '2. Na barra direita em **Notebook options**:\n',
        '   - **Accelerator:** `GPU T4 x2` (grátis, só precisa conta verificada por SMS)\n',
        '   - **Internet:** `ON`\n',
        '3. (Opcional — Auto-conexão!) Cole sua `DISPATCH_API_KEY` na variável abaixo para o notebook se registrar SOZINHO no painel sem precisar copiar URL.\n',
        '4. Clique em **Run All** — em ~2 minutos sua API Cinema (Chatterbox Multilingual + Demucs Vocal Cleaner) estará rodando em ~0.6s por áudio!\n',
      ]
    : [
        '# Dispatch Cinema Voice Engine — Google Colab GPU T4 Grátis\n',
        '1. Vá em **Ambiente de execução → Alterar o tipo de ambiente de execução → GPU T4**.\n',
        '2. (Opcional — Auto-conexão!) Cole sua `DISPATCH_API_KEY` abaixo para conectar sozinho no Dispatch.\n',
        '3. Clique em **Executar tudo (Ctrl+F9)**.\n',
      ];

  const nb = {
    nbformat: 4,
    nbformat_minor: 0,
    metadata: {
      colab: { name: nbName, provenance: [] },
      accelerator: 'GPU',
      kernelspec: { name: 'python3', display_name: 'Python 3' },
    },
    cells: [
      {
        cell_type: 'markdown',
        metadata: {},
        source: setupNote,
      },
      {
        cell_type: 'code',
        execution_count: null,
        metadata: {},
        outputs: [],
        source: [
          `DISPATCH_PANEL_URL = "${cleanPanel}"\n`,
          'DISPATCH_API_KEY = ""  # Opcional: cole sua API Key Admin do Dispatch para auto-conectar sem copiar URL\n',
          'WORKER_SECRET = "dispatch-cinema-worker"\n',
          '\n',
          '!apt-get -qq update && apt-get -qq install -y sox libsox-fmt-all git\n',
          '!test -d /opt/qwen3-pkgs/qwen_tts || pip -q install --target /opt/qwen3-pkgs --no-deps qwen-tts "transformers==4.57.3" "huggingface-hub==0.36.0" "tokenizers==0.22.1" sox\n',
          '!pip -q install faster-whisper onnxruntime fastapi uvicorn python-multipart torchaudio soundfile requests demucs munch einops pydub librosa pyyaml argbind f5-tts ffmpy importlib-resources markdown2 pyloudnorm "protobuf>=6.31.1"\n',
          '!pip -q install --no-deps descript-audio-codec descript-audiotools flatten-dict julius randomname pystoi torch-stoi\n',
          '!test -d /opt/seed-vc/.git || git clone --depth 1 https://github.com/Plachtaa/seed-vc.git /opt/seed-vc\n',
          '!test -x /usr/local/bin/cloudflared || (wget -q https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -O /usr/local/bin/cloudflared && chmod +x /usr/local/bin/cloudflared)\n',
        ],
      },
      {
        cell_type: 'code',
        execution_count: null,
        metadata: {},
        outputs: [],
        source: [
          'import os; os.environ["USE_TF"] = "0"; os.environ["TRANSFORMERS_NO_TF"] = "1"\n',
          'import sys; sys.path.insert(0, "/opt/qwen3-pkgs"); sys.path.append("/opt/seed-vc")\n',
          'import asyncio, gc, hashlib, inspect, io, os, re, shutil, socket, subprocess, tempfile, threading, time, numpy as np, requests, soundfile as sf, torch, uvicorn\n',
          'from fastapi import FastAPI, File, Form, UploadFile, Header, HTTPException\n',
          'from fastapi.responses import Response\n',
          'from faster_whisper import WhisperModel\n',
          'from huggingface_hub import hf_hub_download\n',
          'from qwen_tts import Qwen3TTSModel\n',
          '# Optional fallback reference: ChatterboxMultilingualTTS\n',
          'try:\n',
          '    from f5_tts.api import F5TTS\n',
          'except Exception as _f5_imp_err:\n',
          '    F5TTS = None\n',
          '    print("[Cinema v8.2] F5-TTS import skip:", _f5_imp_err, flush=True)\n',
          '\n',
          'gc.collect()\n',
          'if torch.cuda.is_available(): torch.cuda.empty_cache()\n',
          'device = "cuda:0" if torch.cuda.is_available() else "cpu"\n',
          'gpu_name = torch.cuda.get_device_name(0) if torch.cuda.is_available() else "CPU"\n',
          'print(f"[Cinema v8.2 HD] Carregando Qwen3-TTS 1.7B + F5-TTS PT-BR + Whisper Turbo + Seed-VC 42-step em {device} ({gpu_name})...", flush=True)\n',
          'model = Qwen3TTSModel.from_pretrained("Qwen/Qwen3-TTS-12Hz-1.7B-Base", device_map=device, dtype=torch.float16 if torch.cuda.is_available() else torch.float32)\n',
          'f5_ptbr = None\n',
          'if F5TTS is not None:\n',
          '    try:\n',
          '        ckpt_pt = hf_hub_download(repo_id="firstpixel/F5-TTS-pt-br", filename="pt-br/model_last.safetensors")\n',
          '        vocab_pt = hf_hub_download(repo_id="SWivid/F5-TTS", filename="F5TTS_Base/vocab.txt")\n',
          '        f5_ptbr = F5TTS(model="F5TTS_Base", ckpt_file=ckpt_pt, vocab_file=vocab_pt, device=device)\n',
          '        print("[Cinema v8.2 HD] F5-TTS PT-BR carregado em GPU (sotaque BR nativo)!", flush=True)\n',
          '    except Exception as _f5_err:\n',
          '        print("[Cinema v8.2 HD] F5-TTS PT-BR skip (usando Qwen3):", _f5_err, flush=True)\n',
          'whisper_name = "large-v3-turbo"\n',
          'try:\n',
          '    # CPU int8 frees ~3.2 GB of T4 GPU VRAM so Qwen3 + Seed-VC never OOM (runs once per voice and caches)\n',
          '    whisper_model = WhisperModel(whisper_name, device="cpu", compute_type="int8", cpu_threads=4)\n',
          'except Exception:\n',
          '    whisper_name = "small"\n',
          '    whisper_model = WhisperModel("small", device="cpu", compute_type="int8", cpu_threads=4)\n',
          'print(f"[Cinema v8 Timbre Lock] Whisper {whisper_name} pronto em CPU int8 (GPU 100% livre p/ Qwen3 + Seed-VC)!", flush=True)\n',
          'seed_vc = None\n',
          'try:\n',
          '    _cwd = os.getcwd()\n',
          '    os.chdir("/opt/seed-vc")\n',
          '    from seed_vc_wrapper import SeedVCWrapper\n',
          '    from hf_utils import load_custom_model_from_hf\n',
          '    from modules.campplus.DTDNN import CAMPPlus\n',
          '    from modules.bigvgan import bigvgan\n',
          '    class _SpeechOnlySeedVC(SeedVCWrapper):\n',
          '        def _load_f0_model(self):\n',
          '            self.model_f0 = None\n',
          '            self.to_mel_f0 = None\n',
          '        def _load_additional_modules(self):\n',
          '            campplus_ckpt_path = load_custom_model_from_hf("funasr/campplus", "campplus_cn_common.bin", config_filename=None)\n',
          '            self.campplus_model = CAMPPlus(feat_dim=80, embedding_size=192)\n',
          '            self.campplus_model.load_state_dict(torch.load(campplus_ckpt_path, map_location="cpu"))\n',
          '            self.campplus_model.eval().to(self.device)\n',
          '            self.bigvgan_model = bigvgan.BigVGAN.from_pretrained("nvidia/bigvgan_v2_22khz_80band_256x", use_cuda_kernel=False)\n',
          '            self.bigvgan_model.remove_weight_norm()\n',
          '            self.bigvgan_model = self.bigvgan_model.eval().to(self.device)\n',
          '            self.bigvgan_44k_model = None\n',
          '            self.rmvpe = None\n',
          '    seed_vc = _SpeechOnlySeedVC(device=torch.device(device))\n',
          '    os.chdir(_cwd)\n',
          '    print("[Cinema v8 Timbre Lock] Seed-VC carregado com sucesso em GPU!", flush=True)\n',
          'except Exception as _svc_err:\n',
          '    try: os.chdir(_cwd)\n',
          '    except Exception: pass\n',
          '    print("[Cinema v8 Timbre Lock] Seed-VC skip (usando Qwen3 puro):", _svc_err, flush=True)\n',
          'ref_cache = {}\n',
          'gpu_lock = threading.Lock()\n',
          'LANG_MAP = {"pt": "Portuguese", "es": "Spanish", "en": "English", "fr": "French", "it": "Italian", "de": "German"}\n',
          'PROMPT_HINTS = {"pt": "Fala natural em português do Brasil, gírias brasileiras, áudio de WhatsApp.", "es": "Habla natural en español latinoamericano, nota de voz.", "en": "Natural conversational English voice message."}\n',
          'STYLE_TEMP = {"calmo": 0.50, "executivo": 0.52, "natural": 0.56, "amigavel": 0.60, "comercial": 0.62, "urgente": 0.65}\n',
          'GEN_PARAMS = set(inspect.signature(model.generate_voice_clone).parameters.keys())\n',
          'PROMPT_PARAMS = set(inspect.signature(model.create_voice_clone_prompt).parameters.keys()) if hasattr(model, "create_voice_clone_prompt") else set()\n',
          'app = FastAPI(title="Dispatch Cinema v8.2 HD Worker (F5 PT-BR + Qwen3 + Seed-VC 42-step + Neural Denoise)")\n',
          '\n',
          'def denoise_ref_audio(in_path: str, out_path: str) -> str:\n',
          '    """Neural vocal isolation (Demucs htdemucs) to strip room reverb/noise once per voice."""\n',
          '    tmp_dir = tempfile.mkdtemp(prefix="v82-denoise-")\n',
          '    try:\n',
          '        dev_arg = "cuda" if torch.cuda.is_available() else "cpu"\n',
          '        r = subprocess.run(["demucs", "--two-stems=vocals", "-n", "htdemucs", "-d", dev_arg, in_path, "-o", tmp_dir], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=45)\n',
          '        stem_name = os.path.splitext(os.path.basename(in_path))[0]\n',
          '        vocals = os.path.join(tmp_dir, "htdemucs", stem_name, "vocals.wav")\n',
          '        if r.returncode == 0 and os.path.exists(vocals) and os.path.getsize(vocals) > 4000:\n',
          '            subprocess.run(["ffmpeg", "-nostdin", "-y", "-i", vocals, "-af", "highpass=f=65,silenceremove=start_periods=1:start_duration=0.06:start_threshold=-48dB,atrim=0:18.0", "-ac", "1", "-ar", "24000", out_path], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)\n',
          '            if os.path.exists(out_path) and os.path.getsize(out_path) > 4000:\n',
          '                return out_path\n',
          '    except Exception as _de:\n',
          '        print("[Cinema v8.2 Denoise fallback]", _de, flush=True)\n',
          '    finally:\n',
          '        shutil.rmtree(tmp_dir, ignore_errors=True)\n',
          '    return in_path\n',
          '\n',
          'def trim_trailing_artifact(wav_np, sr):\n',
          '    try:\n',
          '        arr = np.asarray(wav_np, dtype=np.float32)\n',
          '        if arr.ndim > 1: arr = arr.mean(axis=-1)\n',
          '        peak = float(np.max(np.abs(arr))) if arr.size else 0.0\n',
          '        if peak < 1e-4: return arr\n',
          '        thr = peak * 0.015\n',
          '        idx = np.where(np.abs(arr) > thr)[0]\n',
          '        if idx.size == 0: return arr\n',
          '        end = min(arr.size, int(idx[-1]) + int(sr * 0.14))\n',
          '        start = max(0, int(idx[0]) - int(sr * 0.04))\n',
          '        out = arr[start:end].copy()\n',
          '        fade = min(int(sr * 0.02), out.size)\n',
          '        if fade > 8: out[-fade:] *= np.linspace(1.0, 0.0, fade, dtype=np.float32)\n',
          '        return out\n',
          '    except Exception:\n',
          '        return wav_np\n',
          '\n',
          'def prepare_ref_clip(raw_bytes: bytes, lang_code: str = "pt"):\n',
          '    lcode = (lang_code or "pt").split("-")[0].lower()\n',
          '    h = hashlib.sha256(raw_bytes).hexdigest()[:20] + "_" + lcode\n',
          '    if h in ref_cache and os.path.exists(ref_cache[h]["path"]):\n',
          '        return ref_cache[h]\n',
          '    raw_p, clean_p, denoised_p, aligned_p, f5_p, w16 = f"/tmp/q82_{h}_raw.wav", f"/tmp/q82_{h}_clean.wav", f"/tmp/q82_{h}_denoise.wav", f"/tmp/q82_{h}_aligned.wav", f"/tmp/q82_{h}_f5.wav", f"/tmp/q82_{h}_16k.wav"\n',
          '    with open(raw_p, "wb") as f: f.write(raw_bytes)\n',
          '    subprocess.run(["ffmpeg", "-nostdin", "-y", "-i", raw_p, "-af", "highpass=f=65,silenceremove=start_periods=1:start_duration=0.06:start_threshold=-48dB,atrim=0:18.0", "-ac", "1", "-ar", "24000", clean_p], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)\n',
          '    pre_p = clean_p if os.path.exists(clean_p) and os.path.getsize(clean_p) > 4000 else raw_p\n',
          '    base_p = pre_p\n',
          '    full_vc_p = base_p\n',
          '    subprocess.run(["ffmpeg", "-nostdin", "-y", "-i", base_p, "-ac", "1", "-ar", "16000", w16], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)\n',
          '    aud_np, _ = sf.read(w16, dtype="float32")\n',
          '    w_lang = lcode if lcode in LANG_MAP else None\n',
          '    raw_segs, _ = whisper_model.transcribe(aud_np, language=w_lang, initial_prompt=PROMPT_HINTS.get(lcode, ""), beam_size=5, vad_filter=True, condition_on_previous_text=True)\n',
          '    segs = list(raw_segs)\n',
          '    kept, cut_end = [], 0.0\n',
          '    f5_kept, f5_end = [], 0.0\n',
          '    for s in segs:\n',
          '        if not kept or s.end <= 15.5:\n',
          '            kept.append(s.text.strip())\n',
          '            cut_end = min(16.0, float(s.end) + 0.10)\n',
          '        if not f5_kept or s.end <= 10.0:\n',
          '            f5_kept.append(s.text.strip())\n',
          '            f5_end = min(10.5, float(s.end) + 0.10)\n',
          '    ref_text = " ".join(t for t in kept if t).strip()\n',
          '    f5_text = " ".join(t for t in f5_kept if t).strip() or ref_text\n',
          '    use_p = base_p\n',
          '    if cut_end >= 2.5:\n',
          '        fade_st = max(0.0, cut_end - 0.025)\n',
          '        subprocess.run(["ffmpeg", "-nostdin", "-y", "-i", base_p, "-t", f"{cut_end:.3f}", "-af", f"afade=t=out:st={fade_st:.3f}:d=0.025", "-ac", "1", "-ar", "24000", aligned_p], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)\n',
          '        if os.path.exists(aligned_p) and os.path.getsize(aligned_p) > 4000:\n',
          '            use_p = aligned_p\n',
          '    use_f5_p = use_p\n',
          '    if f5_end >= 2.5:\n',
          '        f5_fade = max(0.0, f5_end - 0.025)\n',
          '        subprocess.run(["ffmpeg", "-nostdin", "-y", "-i", base_p, "-t", f"{f5_end:.3f}", "-af", f"afade=t=out:st={f5_fade:.3f}:d=0.025", "-ac", "1", "-ar", "24000", f5_p], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)\n',
          '        if os.path.exists(f5_p) and os.path.getsize(f5_p) > 4000:\n',
          '            use_f5_p = f5_p\n',
          '    xvec_only = len(ref_text) < 6\n',
          '    prompt = None\n',
          '    if hasattr(model, "create_voice_clone_prompt"):\n',
          '        p_kw = {"ref_audio": use_p}\n',
          '        if xvec_only and "x_vector_only_mode" in PROMPT_PARAMS:\n',
          '            p_kw["x_vector_only_mode"] = True\n',
          '        else:\n',
          '            p_kw["ref_text"] = ref_text\n',
          '        prompt = model.create_voice_clone_prompt(**p_kw)\n',
          '    print(f"[Cinema v8.2 Ref {h}] dur={cut_end:.1f}s | denoised={base_p == denoised_p} | ref_text={ref_text[:140]}", flush=True)\n',
          '    entry = {"path": use_p, "vc_ref": full_vc_p, "f5_path": use_f5_p, "f5_text": f5_text, "text": ref_text, "dur": round(cut_end, 1), "prompt": prompt, "xvec_only": xvec_only}\n',
          '    ref_cache[h] = entry\n',
          '    return entry\n',
          '\n',
          'def run_seed_vc(src_path, target_path, diffusion_steps=42, cfg_rate=0.72, pitch_shift=0):\n',
          '    _gen = seed_vc.convert_voice(\n',
          '        source=src_path,\n',
          '        target=target_path,\n',
          '        diffusion_steps=int(diffusion_steps),\n',
          '        length_adjust=1.0,\n',
          '        inference_cfg_rate=float(cfg_rate),\n',
          '        f0_condition=False,\n',
          '        auto_f0_adjust=True,\n',
          '        pitch_shift=int(pitch_shift or 0),\n',
          '        stream_output=False,\n',
          '    )\n',
          '    vc_out = None\n',
          '    if inspect.isgenerator(_gen):\n',
          '        try:\n',
          '            while True:\n',
          '                _item = next(_gen)\n',
          '                if isinstance(_item, tuple) and len(_item) == 2 and _item[1] is not None:\n',
          '                    vc_out = _item[1][1] if isinstance(_item[1], tuple) else _item[1]\n',
          '        except StopIteration as _si:\n',
          '            if _si.value is not None:\n',
          '                vc_out = _si.value\n',
          '    else:\n',
          '        vc_out = _gen\n',
          '    return vc_out\n',
          '\n',
          'vc_ref_cache = {}\n',
          'def prepare_vc_ref_only(raw_bytes: bytes):\n',
          '    h = hashlib.sha256(raw_bytes).hexdigest()[:20]\n',
          '    if h in vc_ref_cache and os.path.exists(vc_ref_cache[h]):\n',
          '        return vc_ref_cache[h]\n',
          '    raw_p, vc_ref_p, denoised_p = f"/tmp/v82ref_{h}_raw.wav", f"/tmp/v82ref_{h}_clean.wav", f"/tmp/v82ref_{h}_denoise.wav"\n',
          '    with open(raw_p, "wb") as f: f.write(raw_bytes)\n',
          '    subprocess.run(["ffmpeg", "-nostdin", "-y", "-i", raw_p, "-af", "highpass=f=65,silenceremove=start_periods=1:start_duration=0.06:start_threshold=-48dB,atrim=0:18.0", "-ac", "1", "-ar", "24000", vc_ref_p], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)\n',
          '    pre_p = vc_ref_p if os.path.exists(vc_ref_p) and os.path.getsize(vc_ref_p) > 4000 else raw_p\n',
          '    out_p = pre_p\n',
          '    vc_ref_cache[h] = out_p\n',
          '    return out_p\n',
          '\n',
          '@app.get("/health")\n',
          'def health():\n',
          '    return {"ok": True, "device": "cuda" if torch.cuda.is_available() else "cpu", "gpu": gpu_name, "model": "qwen3-cinema-v8.3-pure", "whisper": whisper_name, "f5_ptbr": f5_ptbr is not None, "seed_vc": seed_vc is not None, "vc": seed_vc is not None, "denoise": False, "diffusion_steps": 28}\n',
          '\n',
          '@app.post("/tts")\n',
          'async def tts(\n',
          '    text: str = Form(...),\n',
          '    language: str = Form("pt"),\n',
          '    style: str = Form("natural"),\n',
          '    model_name: str = Form("", alias="model"),\n',
          '    temperature: float = Form(0.0),\n',
          '    reference_audio: UploadFile = File(None),\n',
          '    authorization: str = Header(default=""),\n',
          '):\n',
          '    if WORKER_SECRET and authorization and authorization != f"Bearer {WORKER_SECRET}":\n',
          '        raise HTTPException(status_code=401, detail="Invalid worker token")\n',
          '    lcode = (language or "pt").split("-")[0].lower()\n',
          '    q_lang = LANG_MAP.get(lcode, "Portuguese")\n',
          '    req_model = (model_name or "").strip().lower()\n',
          '    raw_ref = await reference_audio.read() if reference_audio is not None else None\n',
          '    if not raw_ref:\n',
          '        raise HTTPException(status_code=400, detail="reference_audio required")\n',
          '    base_t = STYLE_TEMP.get((style or "natural").strip().lower(), 0.56)\n',
          '    req_t = float(temperature or 0.0)\n',
          '    safe_temp = max(0.45, min(0.68, base_t if req_t <= 0.05 else min(req_t, base_t + 0.04)))\n',
          '    use_vc = (seed_vc is not None) and ("seedvc" in req_model)\n',
          '    want_f5 = (f5_ptbr is not None) and (lcode == "pt") and ("f5" in req_model)\n',
          '    def _infer():\n',
          '        with gpu_lock:\n',
          '            ref = prepare_ref_clip(raw_ref, lcode)\n',
          '            clean_wav = None\n',
          '            out_sr = 24000\n',
          '            s1_name = "Qwen3-TTS 1.7B HD"\n',
          '            if want_f5 and len(ref.get("f5_text") or "") >= 4:\n',
          '                try:\n',
          '                    f5_wav, f5_sr, _ = f5_ptbr.infer(\n',
          '                        ref_file=ref["f5_path"],\n',
          '                        ref_text=ref["f5_text"],\n',
          '                        gen_text=text.strip().lower(),\n',
          '                        speed=1.0,\n',
          '                        nfe_step=32,\n',
          '                        cfg_strength=2.0,\n',
          '                        remove_silence=False,\n',
          '                    )\n',
          '                    clean_wav = trim_trailing_artifact(f5_wav, f5_sr)\n',
          '                    out_sr = f5_sr\n',
          '                    s1_name = "F5-TTS PT-BR"\n',
          '                except Exception as _f5e:\n',
          '                    print("[F5-TTS PT-BR fallback -> Qwen3]", _f5e, flush=True)\n',
          '            if clean_wav is None:\n',
          '                g_kw = {"text": text.strip(), "language": q_lang}\n',
          '                if "temperature" in GEN_PARAMS: g_kw["temperature"] = safe_temp\n',
          '                if "top_p" in GEN_PARAMS: g_kw["top_p"] = 0.86\n',
          '                if "top_k" in GEN_PARAMS: g_kw["top_k"] = 35\n',
          '                if "repetition_penalty" in GEN_PARAMS: g_kw["repetition_penalty"] = 1.07\n',
          '                if "subtalker_temperature" in GEN_PARAMS: g_kw["subtalker_temperature"] = 0.60\n',
          '                if "subtalker_top_p" in GEN_PARAMS: g_kw["subtalker_top_p"] = 0.85\n',
          '                if "subtalker_top_k" in GEN_PARAMS: g_kw["subtalker_top_k"] = 35\n',
          '                if ref.get("prompt") is not None:\n',
          '                    g_kw["voice_clone_prompt"] = ref["prompt"]\n',
          '                else:\n',
          '                    g_kw["ref_audio"] = ref["path"]\n',
          '                    if ref.get("xvec_only") and "x_vector_only_mode" in GEN_PARAMS:\n',
          '                        g_kw["x_vector_only_mode"] = True\n',
          '                    else:\n',
          '                        g_kw["ref_text"] = ref["text"]\n',
          '                wavs, sr = model.generate_voice_clone(**g_kw)\n',
          '                clean_wav = trim_trailing_artifact(wavs[0], sr)\n',
          '                out_sr = sr\n',
          '                s1_name = "Qwen3-TTS 1.7B HD"\n',
          '            eng_label = f"{s1_name} (GPU T4)"\n',
          '            if use_vc:\n',
          '                s1_p = f"/tmp/q82_s1_{int(time.time()*1000)}.wav"\n',
          '                try:\n',
          '                    sf.write(s1_p, clean_wav, out_sr, format="WAV", subtype="PCM_16")\n',
          '                    vc_out = run_seed_vc(s1_p, ref.get("vc_ref") or ref["path"], diffusion_steps=28, cfg_rate=0.72)\n',
          '                    if vc_out is not None and len(vc_out) > 1000:\n',
          '                        clean_wav = trim_trailing_artifact(vc_out, 22050)\n',
          '                        out_sr = 22050\n',
          '                        eng_label = f"{s1_name} + Seed-VC 42-step HD (GPU T4)"\n',
          '                except Exception as _vce:\n',
          '                    print("[Seed-VC fallback -> Stage1]", _vce, flush=True)\n',
          '                finally:\n',
          '                    try: os.remove(s1_p)\n',
          '                    except Exception: pass\n',
          '            if torch.cuda.is_available(): torch.cuda.empty_cache()\n',
          '            buf = io.BytesIO()\n',
          '            sf.write(buf, clean_wav, out_sr, format="WAV", subtype="PCM_16")\n',
          '            hdr_ref = re.sub(r"[^\\x20-\\x7E]", "", (ref.get("text") or ""))[:140]\n',
          '            return Response(content=buf.getvalue(), media_type="audio/wav", headers={"X-Voice-Engine": eng_label, "X-Ref-Text": hdr_ref})\n',
          '    return await asyncio.to_thread(_infer)\n',
          '\n',
          '@app.post("/vc")\n',
          'async def vc_direct(\n',
          '    source_audio: UploadFile = File(...),\n',
          '    reference_audio: UploadFile = File(...),\n',
          '    diffusion_steps: int = Form(28),\n',
          '    cfg_rate: float = Form(0.72),\n',
          '    pitch_shift: int = Form(0),\n',
          '    authorization: str = Header(default=""),\n',
          '):\n',
          '    if WORKER_SECRET and authorization and authorization != f"Bearer {WORKER_SECRET}":\n',
          '        raise HTTPException(status_code=401, detail="Invalid worker token")\n',
          '    if seed_vc is None:\n',
          '        raise HTTPException(status_code=503, detail="Seed-VC indisponivel nesta GPU")\n',
          '    raw_src = await source_audio.read()\n',
          '    raw_ref = await reference_audio.read()\n',
          '    if not raw_src or not raw_ref:\n',
          '        raise HTTPException(status_code=400, detail="source_audio e reference_audio obrigatorios")\n',
          '    steps = max(16, min(45, int(diffusion_steps or 28)))\n',
          '    cfg = max(0.4, min(0.95, float(cfg_rate or 0.72)))\n',
          '    pshift = max(-12, min(12, int(pitch_shift or 0)))\n',
          '    def _convert():\n',
          '        with gpu_lock:\n',
          '            uid = f"{int(time.time()*1000)}_{os.getpid()}"\n',
          '            src_in, src_wav = f"/tmp/vc_in_{uid}", f"/tmp/vc_src_{uid}.wav"\n',
          '            try:\n',
          '                with open(src_in, "wb") as f: f.write(raw_src)\n',
          '                subprocess.run(["ffmpeg", "-nostdin", "-y", "-i", src_in, "-af", "highpass=f=65,silenceremove=start_periods=1:start_duration=0.05:start_threshold=-46dB", "-ac", "1", "-ar", "24000", src_wav], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)\n',
          '                ref_p = prepare_vc_ref_only(raw_ref)\n',
          '                vc_out = run_seed_vc(src_wav, ref_p, diffusion_steps=steps, cfg_rate=cfg, pitch_shift=pshift)\n',
          '                if vc_out is None or len(vc_out) < 500:\n',
          '                    raise RuntimeError("Seed-VC retornou audio vazio")\n',
          '                clean_wav = trim_trailing_artifact(vc_out, 22050)\n',
          '                buf = io.BytesIO()\n',
          '                sf.write(buf, clean_wav, 22050, format="WAV", subtype="PCM_16")\n',
          '                return Response(content=buf.getvalue(), media_type="audio/wav", headers={"X-Voice-Engine": "Seed-VC 42-step HD Voz-para-Voz (GPU T4)"})\n',
          '            finally:\n',
          '                if torch.cuda.is_available(): torch.cuda.empty_cache()\n',
          '                for _p in (src_in, src_wav):\n',
          '                    try:\n',
          '                        if os.path.exists(_p): os.remove(_p)\n',
          '                    except Exception: pass\n',
          '    return await asyncio.to_thread(_convert)\n',
          '\n',
          '@app.post("/isolate-vocals")\n',
          'async def isolate_vocals(audio: UploadFile = File(...)):\n',
          '    tmp_dir = tempfile.mkdtemp(prefix="dsp-demucs-")\n',
          '    try:\n',
          '        in_p = os.path.join(tmp_dir, "in.wav")\n',
          '        with open(in_p, "wb") as f: f.write(await audio.read())\n',
          '        out_dir = os.path.join(tmp_dir, "out")\n',
          '        subprocess.run(["demucs", "--two-stems=vocals", "-n", "htdemucs", in_p, "-o", out_dir], check=True)\n',
          '        vocals = os.path.join(out_dir, "htdemucs", "in", "vocals.wav")\n',
          '        if not os.path.exists(vocals):\n',
          '            raise RuntimeError("vocals.wav not produced")\n',
          '        with open(vocals, "rb") as f:\n',
          '            return Response(content=f.read(), media_type="audio/wav")\n',
          '    finally:\n',
          '        shutil.rmtree(tmp_dir, ignore_errors=True)\n',
          '\n',
          'def pick_port(start=8766):\n',
          '    for p in range(start, start + 25):\n',
          '        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:\n',
          '            if s.connect_ex(("127.0.0.1", p)) != 0:\n',
          '                return p\n',
          '    return start\n',
          '\n',
          'PORT = pick_port(8766)\n',
          'threading.Thread(target=lambda: uvicorn.run(app, host="0.0.0.0", port=PORT, log_level="warning"), daemon=True).start()\n',
          'time.sleep(2)\n',
          'proc = subprocess.Popen(["/usr/local/bin/cloudflared", "tunnel", "--protocol", "http2", "--url", f"http://127.0.0.1:{PORT}"], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)\n',
          'tunnel_url = ""\n',
          'def register_loop(base_url):\n',
          '    while True:\n',
          '        if DISPATCH_API_KEY and DISPATCH_PANEL_URL:\n',
          '            try:\n',
          '                r = requests.post(f"{DISPATCH_PANEL_URL}/v1/voices/worker-register", headers={"x-api-key": DISPATCH_API_KEY}, json={"url": base_url + "/tts", "apiKey": WORKER_SECRET, "model": "qwen3-cinema-v8.3-pure", "gpu": "cuda"}, timeout=12)\n',
          '                print(f"[Auto-Sync Dispatch] HTTP {r.status_code}: {r.text[:120]}")\n',
          '            except Exception as e:\n',
          '                print("[Auto-Sync Erro]", e)\n',
          '        time.sleep(120)\n',
          '\n',
          'for line in proc.stdout:\n',
          '    m = re.search(r"https://[a-z0-9-]+\\.trycloudflare\\.com", line)\n',
          '    if m and not tunnel_url:\n',
          '        tunnel_url = m.group(0)\n',
          '        print("\\n=======================================================")\n',
          '        print("DISPATCH CINEMA v8.3 PURE ONLINE (QWEN3-TTS 1.7B HD + SEED-VC /vc)!")\n',
          '        print("Endpoint URL:", tunnel_url + "/tts")\n',
          '        print("Bearer Key:  ", WORKER_SECRET)\n',
          '        print("=======================================================\\n", flush=True)\n',
          '        if DISPATCH_API_KEY:\n',
          '            threading.Thread(target=register_loop, args=(tunnel_url,), daemon=True).start()\n',
        ],
      },
    ],
  };
  return JSON.stringify(nb, null, 2);
}

export function buildColabNotebookJson(panelUrl = 'https://dispatchbrazil.sbs') {
  return buildCinemaGpuNotebookJson({ platform: 'colab', panelUrl });
}

// ============================================================================
// Dispatch v4.1.0 · Live Speech-to-Voice / Speech-to-Text & Media Anti-Hash
// ============================================================================

const WHISPER_GRADIO_SPACES = [
  {
    id: 'fast_whisper_turbo',
    label: 'Whisper V3 Turbo (ZeroGPU #1)',
    baseUrl: 'https://mrfakename-fast-whisper-turbo.hf.space',
    fnName: 'transcribe',
    buildArgs: (fileObj) => [fileObj, 'transcribe'],
  },
  {
    id: 'hf_whisper_v3',
    label: 'Whisper Large V3 (ZeroGPU #2)',
    baseUrl: 'https://hf-audio-whisper-large-v3.hf.space',
    fnName: 'transcribe',
    buildArgs: (fileObj) => [fileObj, 'transcribe'],
  },
  {
    id: 'kingnish_whisper_turbo',
    label: 'Whisper Realtime Turbo (ZeroGPU #3)',
    baseUrl: 'https://kingnish-realtime-whisper-large-v3-turbo.hf.space',
    fnName: 'transcribe',
    buildArgs: (fileObj) => [fileObj, ''],
  },
  {
    id: 'openai_whisper_space',
    label: 'OpenAI Whisper (ZeroGPU #4)',
    baseUrl: 'https://openai-whisper.hf.space',
    fnName: 'predict',
    buildArgs: (fileObj) => [fileObj, 'transcribe'],
  },
];

async function conditionAudioForStt(inputBuffer, originalExt = '.webm') {
  const ffOk = await hasFfmpeg();
  if (!ffOk) {
    return {
      buffer: inputBuffer,
      ext: originalExt || '.webm',
      mimetype: originalExt === '.mp3' ? 'audio/mpeg' : originalExt === '.wav' ? 'audio/wav' : 'audio/ogg',
    };
  }
  const tmp = makeTempDir('dsp-stt-');
  try {
    const safeExt = /\.[a-z0-9]{2,5}$/i.test(originalExt) ? originalExt.toLowerCase() : '.webm';
    const inFile = path.join(tmp, `in${safeExt}`);
    const outMp3 = path.join(tmp, 'speech.mp3');
    fs.writeFileSync(inFile, inputBuffer);
    await runFfmpeg([
      '-y', '-i', inFile,
      '-t', '180',
      '-af', 'highpass=f=75,lowpass=f=8000,loudnorm=I=-16:TP=-1.5:LRA=11',
      '-ac', '1',
      '-ar', '16000',
      '-c:a', 'libmp3lame',
      '-b:a', '48k',
      outMp3,
    ], 30000);
    if (fs.existsSync(outMp3) && fs.statSync(outMp3).size > 256) {
      return { buffer: fs.readFileSync(outMp3), ext: '.mp3', mimetype: 'audio/mpeg' };
    }
  } catch {} finally {
    cleanupTempDir(tmp);
  }
  return {
    buffer: inputBuffer,
    ext: originalExt || '.ogg',
    mimetype: originalExt === '.mp3' ? 'audio/mpeg' : 'audio/ogg',
  };
}

function cleanWhisperArtifacts(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  // Remove common Whisper silence hallucinations in PT/ES/EN
  s = s
    .replace(/\[(?:música|musica|silêncio|silencio|aplausos|risos|ruído|music|silence|applause)\]/gi, '')
    .replace(/\((?:música|musica|silêncio|silencio|music|silence)\)/gi, '')
    .replace(/^(?:legendas?\s+pela\s+comunidade\s+amara\.org\.?|obrigado\s+por\s+assistir\.?|subtitles?\s+by\s+.*)$/gim, '')
    .replace(/\b(no|por|via|chave|pelo|aceita|faz|fazer|pagar|paguei|mandei|mandar|enviar|fiz(?:\s+o)?|com(?:\s+o)?)\s+(?:picos|pics|piks|peaks)\b/gi, '$1 Pix')
    .replace(/\b(?:picos|pics|piks|peaks)\s+(parcelado|copia\s+e\s+cola|à\s+vista|a\s+vista|agora|já|ja)\b/gi, 'Pix $1')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  return s;
}

function parseGradioTextSse(sseText) {
  const lines = String(sseText || '').split(/\r?\n/);
  for (const line of lines) {
    if (!line.startsWith('data:')) continue;
    const raw = line.slice(5).trim();
    if (!raw) continue;
    try {
      const ev = JSON.parse(raw);
      if (ev.msg === 'process_completed') {
        if (ev.success && Array.isArray(ev.output?.data)) {
          const candidates = ev.output.data
            .filter((x) => typeof x === 'string' && !/^took\s+[\d.]+\s*s$/i.test(x.trim()))
            .map((x) => x.trim())
            .filter(Boolean);
          if (candidates.length) {
            return { ok: true, text: candidates[0] };
          }
        }
        return { ok: false, error: String(ev.output?.error || ev.title || 'Transcrição vazia no Space.') };
      }
      if (ev.msg === 'queue_full') {
        return { ok: false, error: 'Fila de transcrição cheia.' };
      }
    } catch {}
  }
  return { ok: false, error: 'Resposta inesperada do servidor de transcrição.' };
}

async function transcribeViaGradioWhisper(space, audioBuf, mimetype, ext, hfToken = '') {
  const headers = {};
  if (hfToken) headers.Authorization = `Bearer ${hfToken}`;
  const fname = `speech${ext || '.mp3'}`;

  const fd = new FormData();
  fd.append('files', new Blob([audioBuf], { type: mimetype || 'audio/mpeg' }), fname);
  const upRes = await fetch(`${space.baseUrl}/gradio_api/upload`, {
    method: 'POST',
    headers,
    body: fd,
    signal: AbortSignal.timeout(16000),
  });
  if (!upRes.ok) throw new Error(`${space.id} upload HTTP ${upRes.status}`);
  const upJson = await upRes.json();
  const uploadedPath = Array.isArray(upJson) ? upJson[0] : upJson?.path || '';
  if (!uploadedPath) throw new Error(`${space.id} sem path no upload`);

  const fnIndex = await getGradioFnIndex(space.baseUrl, space.fnName);
  const fileObj = {
    path: uploadedPath,
    url: `${space.baseUrl}/gradio_api/file=${uploadedPath}`,
    orig_name: fname,
    mime_type: mimetype || 'audio/mpeg',
    meta: { _type: 'gradio.FileData' },
  };
  const sessionHash = crypto.randomBytes(6).toString('hex');
  const joinRes = await fetch(`${space.baseUrl}/gradio_api/queue/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({
      data: space.buildArgs(fileObj),
      event_data: null,
      fn_index: fnIndex,
      trigger_id: 1,
      session_hash: sessionHash,
    }),
    signal: AbortSignal.timeout(12000),
  });
  if (!joinRes.ok) throw new Error(`${space.id} join HTTP ${joinRes.status}`);

  const sseRes = await fetch(`${space.baseUrl}/gradio_api/queue/data?session_hash=${encodeURIComponent(sessionHash)}`, {
    headers,
    signal: AbortSignal.timeout(32000),
  });
  const sseText = await sseRes.text();
  const parsed = parseGradioTextSse(sseText);
  if (!parsed.ok) throw new Error(`${space.id}: ${parsed.error}`);
  const cleaned = cleanWhisperArtifacts(parsed.text);
  if (!cleaned) throw new Error(`${space.id}: áudio sem fala detectada`);
  return { text: cleaned, engine: space.id, engineLabel: space.label };
}

async function transcribeViaApiKeyProvider(audioBuf, mimetype, ext, langHint = 'pt', aiConfig = null) {
  if (!aiConfig || !aiConfig.apiKey) return null;
  const key = String(aiConfig.apiKey).trim();
  const prov = String(aiConfig.provider || '').toLowerCase();
  const isoLang = String(langHint || 'pt').slice(0, 2).toLowerCase();

  if (prov === 'groq' || key.startsWith('gsk_')) {
    const fd = new FormData();
    fd.append('file', new Blob([audioBuf], { type: mimetype || 'audio/mpeg' }), `speech${ext || '.mp3'}`);
    fd.append('model', 'whisper-large-v3-turbo');
    if (isoLang && isoLang !== 'au') fd.append('language', isoLang);
    fd.append('response_format', 'json');
    const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}` },
      body: fd,
      signal: AbortSignal.timeout(18000),
    });
    if (r.ok) {
      const j = await r.json();
      const txt = cleanWhisperArtifacts(j?.text || '');
      if (txt) return { text: txt, engine: 'groq_whisper', engineLabel: 'Groq Whisper V3 Turbo' };
    }
  }

  if (prov === 'openai' || (key.startsWith('sk-') && !key.startsWith('sk-or-') && !key.startsWith('sk-ant-'))) {
    const fd = new FormData();
    fd.append('file', new Blob([audioBuf], { type: mimetype || 'audio/mpeg' }), `speech${ext || '.mp3'}`);
    fd.append('model', 'whisper-1');
    if (isoLang && isoLang !== 'au') fd.append('language', isoLang);
    const r = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}` },
      body: fd,
      signal: AbortSignal.timeout(22000),
    });
    if (r.ok) {
      const j = await r.json();
      const txt = cleanWhisperArtifacts(j?.text || '');
      if (txt) return { text: txt, engine: 'openai_whisper', engineLabel: 'OpenAI Whisper' };
    }
  }

  if (prov === 'gemini' || key.startsWith('AIza')) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(key)}`;
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: 'Transcreva fielmente o que foi falado neste áudio, mantendo pontuação natural de WhatsApp e retornando APENAS o texto falado sem aspas nem comentários:' },
            { inlineData: { mimeType: mimetype || 'audio/mpeg', data: audioBuf.toString('base64') } },
          ],
        }],
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (r.ok) {
      const j = await r.json();
      const txt = cleanWhisperArtifacts(j?.candidates?.[0]?.content?.parts?.[0]?.text || '');
      if (txt) return { text: txt, engine: 'gemini_audio', engineLabel: 'Gemini Audio Flash' };
    }
  }
  return null;
}

export function resolveWhisperLanguageName(langHint = 'pt-BR', phone = '') {
  const clean = String(langHint || '').trim().toLowerCase();
  if (clean && clean !== 'auto') {
    if (clean.startsWith('es') || clean.includes('span')) return 'spanish';
    if (clean.startsWith('en') || clean.includes('engl')) return 'english';
    if (clean.startsWith('fr') || clean.includes('fren')) return 'french';
    if (clean.startsWith('it') || clean.includes('ital')) return 'italian';
    if (clean.startsWith('de') || clean.includes('germ')) return 'german';
    if (clean.startsWith('pt') || clean.includes('port')) return 'portuguese';
  }
  const digits = String(phone || '').replace(/\D/g, '');
  if (/^(?:52|54|56|57|51|58|34|591|593|595|598|502|503|504|505|506|507)/.test(digits)) return 'spanish';
  if (/^(?:44)/.test(digits) || (digits.length === 11 && digits.startsWith('1'))) return 'english';
  if (/^33/.test(digits)) return 'french';
  if (/^39/.test(digits)) return 'italian';
  if (/^49/.test(digits)) return 'german';
  return 'portuguese';
}

function decodeWavBufferTo16kFloat32(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 44) return null;
  if (buf.subarray(0, 4).toString('ascii') !== 'RIFF' || buf.subarray(8, 12).toString('ascii') !== 'WAVE') {
    return null;
  }
  let offset = 12;
  let audioFormat = 1;
  let numChannels = 1;
  let sampleRate = 16000;
  let bitsPerSample = 16;
  let dataStart = -1;
  let dataLen = 0;

  while (offset + 8 <= buf.length) {
    const id = buf.subarray(offset, offset + 4).toString('ascii');
    const size = buf.readUInt32LE(offset + 4);
    const bodyStart = offset + 8;
    if (id === 'fmt ' && bodyStart + 16 <= buf.length) {
      audioFormat = buf.readUInt16LE(bodyStart);
      numChannels = Math.max(1, buf.readUInt16LE(bodyStart + 2));
      sampleRate = Math.max(4000, buf.readUInt32LE(bodyStart + 4));
      bitsPerSample = buf.readUInt16LE(bodyStart + 14);
    } else if (id === 'data') {
      dataStart = bodyStart;
      dataLen = Math.min(size, buf.length - bodyStart);
      break;
    }
    offset = bodyStart + size + (size % 2);
  }
  if (dataStart < 0 || dataLen < 64 || (audioFormat !== 1 && audioFormat !== 3)) return null;
  const bytesPerSample = Math.max(2, Math.floor(bitsPerSample / 8));
  const frameSize = bytesPerSample * numChannels;
  const totalFrames = Math.floor(dataLen / frameSize);
  if (totalFrames < 100) return null;

  const mono = new Float32Array(totalFrames);
  for (let i = 0; i < totalFrames; i++) {
    let sum = 0;
    const base = dataStart + i * frameSize;
    for (let c = 0; c < numChannels; c++) {
      const pos = base + c * bytesPerSample;
      if (audioFormat === 3 && bitsPerSample === 32) {
        sum += buf.readFloatLE(pos);
      } else if (bitsPerSample === 16) {
        sum += buf.readInt16LE(pos) / 32768.0;
      } else if (bitsPerSample === 32) {
        sum += buf.readInt32LE(pos) / 2147483648.0;
      }
    }
    mono[i] = sum / numChannels;
  }
  if (sampleRate === 16000) return mono;

  const targetLen = Math.max(1, Math.round((mono.length * 16000) / sampleRate));
  const out = new Float32Array(targetLen);
  const ratio = sampleRate / 16000;
  for (let i = 0; i < targetLen; i++) {
    const srcIdx = i * ratio;
    const i0 = Math.floor(srcIdx);
    const i1 = Math.min(mono.length - 1, i0 + 1);
    const frac = srcIdx - i0;
    out[i] = mono[i0] * (1 - frac) + mono[i1] * frac;
  }
  return out;
}

async function decodeAudioTo16kMonoFloat32(inputBuffer, originalExt = '.ogg') {
  const ffOk = await hasFfmpeg();
  if (ffOk) {
    const tmp = makeTempDir('dsp-pcm-');
    try {
      const safeExt = /\.[a-z0-9]{2,5}$/i.test(originalExt) ? originalExt.toLowerCase() : '.ogg';
      const inFile = path.join(tmp, `in${safeExt}`);
      const outPcm = path.join(tmp, 'speech16k.pcm');
      fs.writeFileSync(inFile, inputBuffer);
      await runFfmpeg([
        '-y', '-i', inFile,
        '-t', '150',
        '-af', 'highpass=f=75,lowpass=f=8000,loudnorm=I=-16:TP=-1.5:LRA=11',
        '-ac', '1',
        '-ar', '16000',
        '-f', 's16le',
        outPcm,
      ], 28000);
      if (fs.existsSync(outPcm)) {
        const pcmBuf = fs.readFileSync(outPcm);
        const samples = Math.floor(pcmBuf.byteLength / 2);
        if (samples >= 400) {
          const f32 = new Float32Array(samples);
          for (let i = 0; i < samples; i++) {
            f32[i] = pcmBuf.readInt16LE(i * 2) / 32768.0;
          }
          return f32;
        }
      }
    } catch {} finally {
      cleanupTempDir(tmp);
    }
  }
  return decodeWavBufferTo16kFloat32(inputBuffer);
}

let localWhisperPipelinePromise = null;
let localWhisperMutex = Promise.resolve();

async function getLocalWhisperPipeline(dataDir = '') {
  if (!localWhisperPipelinePromise) {
    localWhisperPipelinePromise = (async () => {
      const { pipeline, env } = await import('@huggingface/transformers');
      const baseDir = dataDir || path.join(process.cwd(), 'data');
      const cacheDir = path.join(baseDir, 'whisper-cache');
      try { fs.mkdirSync(cacheDir, { recursive: true }); } catch {}
      env.cacheDir = cacheDir;
      env.allowLocalModels = true;
      return pipeline('automatic-speech-recognition', 'Xenova/whisper-base', { dtype: 'q8' });
    })().catch((err) => {
      localWhisperPipelinePromise = null;
      throw err;
    });
  }
  return localWhisperPipelinePromise;
}

export function warmLocalWhisperModel(dataDir = '') {
  return getLocalWhisperPipeline(dataDir).catch(() => null);
}

async function transcribeViaLocalWhisperOnnx(inputBuffer, originalExt = '.ogg', { langHint = 'pt-BR', phone = '', dataDir = '' } = {}) {
  const audioFloat32 = await decodeAudioTo16kMonoFloat32(inputBuffer, originalExt);
  if (!audioFloat32 || audioFloat32.length < 400) {
    throw new Error('Decodificação PCM indisponível para este formato.');
  }
  const whisperLang = resolveWhisperLanguageName(langHint, phone);
  const runJob = async () => {
    const transcriber = await getLocalWhisperPipeline(dataDir);
    const out = await transcriber(audioFloat32, {
      language: whisperLang,
      task: 'transcribe',
      chunk_length_s: 30,
      stride_length_s: 5,
    });
    const cleaned = cleanWhisperArtifacts(out?.text || '');
    if (!cleaned) throw new Error('Áudio sem fala detectada.');
    return {
      text: cleaned,
      engine: 'local_whisper_onnx',
      engineLabel: 'Whisper Local ONNX (Grátis · Sem Chave)',
    };
  };
  const next = localWhisperMutex.then(runJob, runJob);
  localWhisperMutex = next.catch(() => {});
  return next;
}

export async function transcribeSpeechBuffer(inputBuffer, {
  inputExt = '.webm',
  mimetype = 'audio/webm',
  langHint = 'pt-BR',
  phone = '',
  dataDir = '',
  browserTranscriptHint = '',
  aiConfig = null,
  hfToken = '',
} = {}) {
  const t0 = Date.now();
  const cleanBrowserHint = cleanWhisperArtifacts(browserTranscriptHint);
  if (!Buffer.isBuffer(inputBuffer) || inputBuffer.length < 250) {
    if (cleanBrowserHint) {
      return {
        text: cleanBrowserHint,
        engine: 'browser_speech',
        engineLabel: 'Captura de Voz Instantânea',
        latencyMs: Date.now() - t0,
      };
    }
    throw new Error('Gravação muito curta ou vazia. Segure e fale por pelo menos 2 segundos.');
  }

  let conditioned = null;
  const ensureConditioned = async () => {
    if (!conditioned) {
      conditioned = await conditionAudioForStt(inputBuffer, inputExt);
    }
    return conditioned;
  };
  const errors = [];

  // 1) Fast direct API key provider ONLY if workspace configured Groq / OpenAI / Gemini (avoids redundant 1st ffmpeg)
  if (aiConfig?.apiKey) {
    try {
      const cond = await ensureConditioned();
      const fastHit = await transcribeViaApiKeyProvider(cond.buffer, cond.mimetype, cond.ext, langHint, aiConfig);
      if (fastHit?.text) {
        return { ...fastHit, latencyMs: Date.now() - t0 };
      }
    } catch (err) {
      errors.push(`API: ${err?.message || err}`);
    }
  }

  // 2) 100% Free Local On-Server Whisper ONNX (single-ffmpeg decode, zero key, zero ZeroGPU quota)
  try {
    const localHit = await transcribeViaLocalWhisperOnnx(inputBuffer, inputExt, { langHint, phone, dataDir });
    if (localHit?.text) {
      return { ...localHit, latencyMs: Date.now() - t0 };
    }
  } catch (err) {
    errors.push(`LocalWhisper: ${err?.message || err}`);
  }

  // 3) Free ZeroGPU Whisper V3 Turbo redundant pool (only condition audio if LocalWhisper failed)
  const condForSpaces = await ensureConditioned();
  const fastTimeoutMs = cleanBrowserHint ? 9500 : 24000;
  const primaryBatch = WHISPER_GRADIO_SPACES.slice(0, 2);
  try {
    const raced = await Promise.race([
      Promise.any(primaryBatch.map((space) => transcribeViaGradioWhisper(space, condForSpaces.buffer, condForSpaces.mimetype, condForSpaces.ext, hfToken))),
      new Promise((_, rej) => setTimeout(() => rej(new Error('whisper_race_timeout')), fastTimeoutMs)),
    ]);
    if (raced?.text) {
      return { ...raced, latencyMs: Date.now() - t0 };
    }
  } catch (err) {
    const subErrs = Array.isArray(err?.errors) ? err.errors.map((e) => e?.message || String(e)) : [err?.message || String(err)];
    errors.push(...subErrs);
  }

  // If browser SpeechRecognition already captured clean live transcript, return immediately instead of waiting on fallback queue
  if (cleanBrowserHint) {
    return {
      text: cleanBrowserHint,
      engine: 'browser_speech',
      engineLabel: 'Captura de Voz ao Vivo',
      latencyMs: Date.now() - t0,
    };
  }

  // Fallback Whisper Spaces (#3 and #4) when no browser hint exists (e.g. uploaded audio file or Firefox)
  for (const space of WHISPER_GRADIO_SPACES.slice(2)) {
    try {
      const hit = await transcribeViaGradioWhisper(space, condForSpaces.buffer, condForSpaces.mimetype, condForSpaces.ext, hfToken);
      if (hit?.text) {
        return { ...hit, latencyMs: Date.now() - t0 };
      }
    } catch (err) {
      errors.push(err?.message || String(err));
    }
  }

  throw new Error(`Não foi possível transcrever o áudio agora (${errors.slice(0, 2).join(' · ') || 'sem fala detectada'}). Fale mais perto do microfone ou tente novamente.`);
}

export function buildSpokenAndTextTemplates(rawTranscript, {
  addFirstName = false,
  destUrl = '',
  isCampaign = true,
} = {}) {
  let clean = String(rawTranscript || '')
    .replace(/\s+/g, ' ')
    .replace(/\b(éé+|ãã+|hum+|ahn+)\b[,.]?\s*/gi, '')
    .replace(/\b(\w+)\s+\1\b/gi, '$1')
    .trim();

  if (!clean) {
    return { rawTranscript: '', spokenTemplate: '', textTemplate: '' };
  }

  // Ensure first letter uppercase and proper ending punctuation
  clean = clean.charAt(0).toUpperCase() + clean.slice(1);
  if (!/[.!?…]$/.test(clean)) clean += '.';

  let withNameSpoken = clean;
  let withNameText = clean;

  if (addFirstName && isCampaign && !/\{\{\s*(?:primeiro_nome|nome)\s*\}\}/i.test(clean)) {
    // Check if speaker already started with a generic greeting ("Oi tudo bem", "Fala irmão", "Opa boa noite", "Olá")
    const greetRe = /^(?:oi+|ol[aá]|opa|fala|e\s*a[ií]|bom\s+dia|boa\s+tarde|boa\s+noite)(?:\s+(?:meu\s+querido|minha\s+querida|irm[aã]o|amigo|amiga|pessoal|cliente|tudo\s+bem(?:\s+com\s+voc[eê])?|beleza|joia))?\s*[,!?.:-]*\s*/i;
    const m = greetRe.exec(clean);
    if (m && m[0].length < clean.length - 6) {
      const rest = clean.slice(m[0].length).trim();
      const restNorm = rest ? rest.charAt(0).toLowerCase() + rest.slice(1) : '';
      const hasTdb = /tudo\s+bem/i.test(m[0]);
      withNameSpoken = hasTdb
        ? `{Oi|Fala|Opa} {{primeiro_nome}}, tudo bem? ${rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : ''}`.trim()
        : `{Oi|Fala|Opa} {{primeiro_nome}}, ${restNorm}`.trim();
      withNameText = hasTdb
        ? `{Oi|Olá|Fala} {{primeiro_nome}}, tudo bem?\n\n${rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : ''}`.trim()
        : `{Oi|Olá|Fala} {{primeiro_nome}}, {{saudacao}}!\n\n${rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : ''}`.trim();
    } else {
      const lowered = clean.charAt(0).toLowerCase() + clean.slice(1);
      withNameSpoken = `{Oi|Fala|Opa} {{primeiro_nome}}, ${lowered}`;
      withNameText = `{Oi|Olá|Fala} {{primeiro_nome}}, {{saudacao}}!\n\n${clean}`;
    }
  }

  // Format written text into clean WhatsApp X1 paragraphs (max 2-3 blocks) if long
  const sentences = withNameText.split(/(?<=[.!?])\s+/).filter(Boolean);
  if (sentences.length >= 3 && !withNameText.includes('\n\n')) {
    const mid = Math.ceil(sentences.length / 2);
    withNameText = `${sentences.slice(0, mid).join(' ')}\n\n${sentences.slice(mid).join(' ')}`;
  } else if (withNameText.includes('\n\n')) {
    const parts = withNameText.split('\n\n');
    const tailSentences = parts[parts.length - 1].split(/(?<=[.!?])\s+/).filter(Boolean);
    if (tailSentences.length >= 3 && parts.length < 3) {
      const mid = Math.ceil(tailSentences.length / 2);
      parts[parts.length - 1] = `${tailSentences.slice(0, mid).join(' ')}\n\n${tailSentences.slice(mid).join(' ')}`;
      withNameText = parts.join('\n\n');
    }
  }

  const cleanUrl = String(destUrl || '').trim();
  const hasUrlAlready = /https?:\/\/[^\s]+|\{\{\s*(?:link|checkout)\s*\}\}/i.test(clean);
  if (cleanUrl && !hasUrlAlready) {
    withNameSpoken = `${withNameSpoken}\n\n${cleanUrl}`;
    withNameText = `${withNameText}\n\n${cleanUrl}`;
  }

  return {
    rawTranscript: clean,
    spokenTemplate: withNameSpoken,
    textTemplate: withNameText,
  };
}

// ---- Spec-Compliant Per-Send Media Anti-Hash Mutator (< 0.2ms, Zero Quality Loss) ----
let ieeeCrcTable = null;
function computeIeeeCrc32(buf) {
  if (!ieeeCrcTable) {
    ieeeCrcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      ieeeCrcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = ieeeCrcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

let oggCrcTable = null;
function computeOggCrc32(buf) {
  if (!oggCrcTable) {
    oggCrcTable = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let r = (i << 24) >>> 0;
      for (let j = 0; j < 8; j++) {
        r = (r & 0x80000000) ? (((r << 1) ^ 0x04c11db7) >>> 0) : ((r << 1) >>> 0);
      }
      oggCrcTable[i] = r >>> 0;
    }
  }
  let crc = 0;
  for (let i = 0; i < buf.length; i++) {
    crc = (((crc << 8) >>> 0) ^ oggCrcTable[((crc >>> 24) ^ buf[i]) & 0xff]) >>> 0;
  }
  return crc >>> 0;
}

export function mutateMediaForUniqueHash(buffer, { kind = '', mimetype = '' } = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 32) return buffer;
  const nonce = crypto.randomBytes(12).toString('hex'); // 24 ASCII hex chars

  try {
    // 1) JPEG (FF D8 ... FF D9): insert valid JPEG COM (0xFF 0xFE) comment segment before EOI
    if (buffer[0] === 0xff && buffer[1] === 0xd8) {
      let eoiPos = -1;
      for (let i = buffer.length - 2; i >= Math.max(2, buffer.length - 64); i--) {
        if (buffer[i] === 0xff && buffer[i + 1] === 0xd9) {
          eoiPos = i;
          break;
        }
      }
      if (eoiPos > 2) {
        const payload = Buffer.from(`dsp:${nonce}`, 'ascii');
        const segLen = payload.length + 2;
        const comSeg = Buffer.alloc(4 + payload.length);
        comSeg[0] = 0xff;
        comSeg[1] = 0xfe;
        comSeg.writeUInt16BE(segLen, 2);
        payload.copy(comSeg, 4);
        return Buffer.concat([buffer.subarray(0, eoiPos), comSeg, buffer.subarray(eoiPos)]);
      }
    }

    // 2) PNG (89 50 4E 47 0D 0A 1A 0A ... IEND): insert valid tEXt ancillary chunk before IEND
    if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
      const iendIdx = buffer.lastIndexOf(Buffer.from('IEND', 'ascii'));
      if (iendIdx >= 12) {
        const chunkStart = iendIdx - 4;
        const typeBuf = Buffer.from('tEXt', 'ascii');
        const dataBuf = Buffer.from(`Software\0dsp-${nonce}`, 'ascii');
        const lenBuf = Buffer.alloc(4);
        lenBuf.writeUInt32BE(dataBuf.length, 0);
        const crcInput = Buffer.concat([typeBuf, dataBuf]);
        const crcBuf = Buffer.alloc(4);
        crcBuf.writeUInt32BE(computeIeeeCrc32(crcInput), 0);
        const textChunk = Buffer.concat([lenBuf, typeBuf, dataBuf, crcBuf]);
        return Buffer.concat([buffer.subarray(0, chunkStart), textChunk, buffer.subarray(chunkStart)]);
      }
    }

    // 3) MP4 / MOV ISO BMFF (ftyp at offset 4): append valid 32-byte 'free' atom
    if (buffer.length > 16 && buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
      const freePayload = Buffer.from(`dsp-${nonce}`, 'ascii'); // 28 bytes
      const boxLen = 8 + freePayload.length;
      const head = Buffer.alloc(8);
      head.writeUInt32BE(boxLen, 0);
      head.write('free', 4, 'ascii');
      return Buffer.concat([buffer, head, freePayload]);
    }

    // 4) RIFF container (WEBP / WAV): append even-aligned JUNK chunk & update RIFF size
    if (buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.length > 16) {
      const junkPayload = Buffer.from(`dsp-${nonce}`, 'ascii'); // 28 bytes (even)
      const chunkHead = Buffer.alloc(8);
      chunkHead.write('JUNK', 0, 'ascii');
      chunkHead.writeUInt32LE(junkPayload.length, 4);
      const out = Buffer.concat([buffer, chunkHead, junkPayload]);
      out.writeUInt32LE(out.length - 8, 4);
      return out;
    }

    // 5) OGG/Opus ('OggS'): mutate vendor string ASCII bytes inside page 1 (OpusTags) & recompute exact Ogg Page CRC32
    if (buffer.subarray(0, 4).toString('ascii') === 'OggS') {
      // Locate second 'OggS' page (OpusTags header page)
      const secondPageIdx = buffer.indexOf(Buffer.from('OggS', 'ascii'), 28);
      if (secondPageIdx > 0 && secondPageIdx + 28 < buffer.length) {
        const segCount = buffer[secondPageIdx + 26];
        const headerEnd = secondPageIdx + 27 + segCount;
        let bodyLen = 0;
        for (let s = 0; s < segCount && secondPageIdx + 27 + s < buffer.length; s++) {
          bodyLen += buffer[secondPageIdx + 27 + s];
        }
        const pageEnd = headerEnd + bodyLen;
        if (pageEnd <= buffer.length && buffer.subarray(headerEnd, headerEnd + 8).toString('ascii') === 'OpusTags') {
          const vendorLen = buffer.readUInt32LE(headerEnd + 8);
          const vendorStart = headerEnd + 12;
          if (vendorLen >= 4 && vendorStart + vendorLen <= pageEnd) {
            const out = Buffer.from(buffer);
            // Replace vendor bytes in-place with same-length ASCII tag so segment table stays 100% untouched
            const replacement = `D${crypto.randomBytes(Math.max(4, vendorLen)).toString('hex')}`.slice(0, vendorLen);
            out.write(replacement, vendorStart, vendorLen, 'ascii');
            // Zero checksum field at offset +22..+25, recompute Ogg CRC32 over exact page slice
            out.writeUInt32LE(0, secondPageIdx + 22);
            const pageCrc = computeOggCrc32(out.subarray(secondPageIdx, pageEnd));
            out.writeUInt32LE(pageCrc, secondPageIdx + 22);
            return out;
          }
        }
      }
    }

    // 6) MP3 ('ID3' or MPEG audio frame sync 0xFF 0xE0): append/update valid 128-byte ID3v1 TAG block
    if (
      buffer.subarray(0, 3).toString('ascii') === 'ID3' ||
      (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0) ||
      String(mimetype).includes('mpeg')
    ) {
      const hasId3v1 = buffer.length > 128 && buffer.subarray(buffer.length - 128, buffer.length - 125).toString('ascii') === 'TAG';
      const baseSlice = hasId3v1 ? buffer.subarray(0, buffer.length - 128) : buffer;
      const tag = Buffer.alloc(128, 0);
      tag.write('TAG', 0, 'ascii');
      tag.write(`dsp-${nonce}`, 97, 'ascii'); // ID3v1 comment field (offset 97..126)
      tag[127] = 255; // Genre: unknown
      return Buffer.concat([baseSlice, tag]);
    }

    // 7) PDF (%PDF-): append harmless PDF comment line after EOF
    if (buffer.subarray(0, 5).toString('ascii') === '%PDF-' || String(mimetype).includes('pdf') || kind === 'document') {
      if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
        return Buffer.concat([buffer, Buffer.from(`\n% dsp-${nonce}\n`, 'ascii')]);
      }
    }
  } catch {}

  return buffer;
}


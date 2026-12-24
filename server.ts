import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const MAX_DOC_CHARS = 120000;
const MAX_QUESTION_CHARS = 2000;
const MAX_HISTORY_TURNS = 12;

const ALLOWED_LANGUAGES: Record<string, string> = {
  tr: 'Türkçe',
  en: 'İngilizce',
  az: 'Azerbaycan Türkçesi',
  de: 'Almanca',
  fr: 'Fransızca',
  es: 'İspanyolca',
  ru: 'Rusça',
  ar: 'Arapça',
  it: 'İtalyanca',
  ja: 'Japonca',
};

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('MISSING_API_KEY');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

interface HistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

function sanitizeHistory(raw: unknown): HistoryMessage[] {
  if (!Array.isArray(raw)) return [];
  const out: HistoryMessage[] = [];
  for (let i = 0; i < raw.length && out.length < MAX_HISTORY_TURNS; i += 1) {
    const item = raw[i] as { role?: unknown; content?: unknown } | null;
    if (!item || (item.role !== 'user' && item.role !== 'assistant')) continue;
    const text = sanitizeText(item.content, 4000);
    if (!text) continue;
    out.push({ role: item.role, content: text });
  }
  return out;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.post('/api/ai/assistant', async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const action = body.action;

      if (action !== 'summarize' && action !== 'qa' && action !== 'translate') {
        res.status(400).json({ error: 'Geçersiz işlem türü.' });
        return;
      }

      const documentText = sanitizeText(body.documentText, MAX_DOC_CHARS);
      const docTitle = sanitizeText(body.docTitle, 200) || 'PDF Belgesi';

      let ai: GoogleGenAI;
      try {
        ai = getGeminiClient();
      } catch {
        res.status(503).json({
          error:
            'Yapay zeka servisi şu anda yapılandırılmamış. Lütfen Settings > Secrets bölümünden API anahtarını kontrol edin.',
        });
        return;
      }

      let systemInstruction = '';
      let userPrompt = '';

      if (action === 'summarize') {
        if (!documentText) {
          res.status(400).json({ error: 'Özetlenecek metin bulunamadı.' });
          return;
        }
        const style = sanitizeText(body.summaryStyle, 32) || 'bullets';
        const styleInstruction =
          style === 'short'
            ? 'Tek bir akıcı paragrafta (maksimum 4-5 cümle) net ve öz bir yönetici özeti yaz.'
            : style === 'detailed'
              ? 'Ana bölümler, önemli veriler, sayılar ve sonuçlar halinde kapsamlı ve yapılandırılmış bir özet hazırla.'
              : 'Önemli noktaları 5 ila 8 net madde işareti (- ) halinde özetle. Varsa kritik rakamları ve tarihleri koru.';

        systemInstruction =
          'Sen Folyo PDF Stüdyo uygulamasının profesyonel belge özetleme asistanısın. ' +
          'Yalnızca verilen belge metnine dayanarak Türkçe yanıt ver. Uydurma bilgi ekleme. ' +
          styleInstruction;

        userPrompt =
          'Belge Adı: ' +
          docTitle +
          '\n\nBelge İçeriği:\n"""\n' +
          documentText +
          '\n"""\n\nLütfen yukarıdaki belge içeriğini belirtilen biçimde özetle.';
      } else if (action === 'qa') {
        const question = sanitizeText(body.question, MAX_QUESTION_CHARS);
        if (!question) {
          res.status(400).json({ error: 'Lütfen bir soru yazın.' });
          return;
        }
        if (!documentText) {
          res.status(400).json({ error: 'Bu belgede okunabilir metin bulunamadı.' });
          return;
        }
        const history = sanitizeHistory(body.history);
        const historyText = history
          .map((m) => (m.role === 'user' ? 'Kullanıcı: ' : 'Asistan: ') + m.content)
          .join('\n');

        systemInstruction =
          'Sen Folyo PDF Stüdyo belge soru-cevap asistanısın. ' +
          'Kullanıcının sorularını yalnızca verilen PDF içeriğine dayanarak açık, anlaşılır ve doğal Türkçe ile yanıtla. ' +
          'Belgede yer almayan bir bilgi sorulursa bunu açıkça belirt. Kısa maddeler ve net ifadeler kullan.';

        userPrompt =
          'Belge Adı: ' +
          docTitle +
          '\n\nBelge İçeriği:\n"""\n' +
          documentText +
          '\n"""\n\n' +
          (historyText ? 'Önceki Sohbet:\n' + historyText + '\n\n' : '') +
          'Yeni Soru: ' +
          question;
      } else if (action === 'translate') {
        const textToTranslate = sanitizeText(body.text, MAX_DOC_CHARS) || documentText;
        if (!textToTranslate) {
          res.status(400).json({ error: 'Çevrilecek metin bulunamadı.' });
          return;
        }
        const targetCode = sanitizeText(body.targetLang, 10) || 'en';
        const targetLabel = ALLOWED_LANGUAGES[targetCode] || 'İngilizce';

        systemInstruction =
          'Sen profesyonel bir teknik ve edebi belge çevirmenisin. ' +
          'Verilen metni anlam, ton, paragraf yapısı ve sayısal verileri koruyarak doğrudan ' +
          targetLabel +
          ' diline çevir. Yalnızca çeviriyi yaz, başına veya sonuna açıklama ekleme.';

        userPrompt = textToTranslate;
      }

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: userPrompt,
        system_instruction: systemInstruction,
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
      });

      const resultText = (interaction.output_text || '').trim();
      if (!resultText) {
        res.status(502).json({ error: 'Asistan yanıt üretemedi. Lütfen tekrar deneyin.' });
        return;
      }

      res.json({ text: resultText });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '';
      if (message.indexOf('403') !== -1 || message.indexOf('PERMISSION_DENIED') !== -1 || message.indexOf('API_KEY_INVALID') !== -1) {
        res.status(403).json({
          error:
            'API anahtarı doğrulanamadı. Lütfen Settings > Secrets panelinden anahtarınızı kontrol edin.',
        });
        return;
      }
      if (message.indexOf('429') !== -1 || message.indexOf('RESOURCE_EXHAUSTED') !== -1) {
        res.status(429).json({
          error: 'İstek sınırı aşıldı. Lütfen birkaç saniye bekleyip tekrar deneyin.',
        });
        return;
      }
      res.status(500).json({ error: 'Yapay zeka servisiyle iletişim kurulamadı.' });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log('Folyo server listening on http://localhost:' + PORT);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

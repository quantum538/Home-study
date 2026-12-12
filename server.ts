import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_TEXT = 'gemini-4-hydrogen';
const MODEL_FAST = 'gemini-3.5-flash-lite';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured. Please set it in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isTransientAiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('500') ||
    msg.includes('INTERNAL') ||
    msg.includes('high demand') ||
    msg.includes('ETIMEDOUT') ||
    msg.includes('ECONNRESET')
  );
}

function formatAiError(err: unknown, fallback = 'Request failed. Please try again.'): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  if (!raw) return fallback;
  if (raw.includes('GEMINI_API_KEY')) return raw;
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return 'Check your Gemini API key in Settings > Secrets.';
  }
  if (raw.includes('503') || raw.includes('UNAVAILABLE') || raw.includes('high demand')) {
    return 'The AI service is temporarily busy. Please try again in a few seconds.';
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return 'API quota reached right now. Please wait a moment or check Settings > Secrets.';
  }
  // If raw is a JSON blob from the SDK, unwrap its inner message cleanly
  if (raw.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as { error?: { message?: string } };
      if (parsed?.error?.message) return parsed.error.message;
    } catch {
      // ignore
    }
  }
  return raw;
}

function safeParseJson<T>(raw: string | undefined, fallback: T): T {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) return fallback;
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return fallback;
  }
}

async function generateWithRetry(
  ai: GoogleGenAI,
  params: {
    preferredModel: string;
    contents: Parameters<GoogleGenAI['models']['generateContent']>[0]['contents'];
    config?: Record<string, unknown>;
  },
) {
  const altModel = params.preferredModel === MODEL_FAST ? MODEL_TEXT : MODEL_FAST;
  const attempts: Array<{ model: string; level: ThinkingLevel; delayMs: number }> = [
    {
      model: params.preferredModel,
      level: params.preferredModel === MODEL_FAST ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
      delayMs: 0,
    },
    {
      model: altModel,
      level: altModel === MODEL_FAST ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
      delayMs: 350,
    },
    {
      model: params.preferredModel,
      level: params.preferredModel === MODEL_FAST ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
      delayMs: 800,
    },
  ];

  let lastErr: unknown;
  for (const attempt of attempts) {
    if (attempt.delayMs > 0) {
      await new Promise((r) => setTimeout(r, attempt.delayMs));
    }
    try {
      return await ai.models.generateContent({
        model: attempt.model,
        contents: params.contents,
        config: {
          ...(params.config || {}),
          thinkingConfig: { thinkingLevel: attempt.level },
        },
      });
    } catch (err) {
      lastErr = err;
      if (!isTransientAiError(err)) {
        throw err;
      }
    }
  }
  throw lastErr;
}

async function streamWithRetry(
  ai: GoogleGenAI,
  params: {
    contents: Parameters<GoogleGenAI['models']['generateContentStream']>[0]['contents'];
    systemInstruction: string;
  },
) {
  try {
    return await ai.models.generateContentStream({
      model: MODEL_FAST,
      contents: params.contents,
      config: {
        systemInstruction: params.systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
      },
    });
  } catch (err) {
    if (!isTransientAiError(err)) throw err;
    await new Promise((r) => setTimeout(r, 300));
    return await ai.models.generateContentStream({
      model: MODEL_TEXT,
      contents: params.contents,
      config: {
        systemInstruction: params.systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
  }
}

function sanitizeSvg(rawSvg: string): string {
  let svg = rawSvg.trim();
  const startIdx = svg.indexOf('<svg');
  const endIdx = svg.lastIndexOf('</svg>');
  if (startIdx === -1 || endIdx === -1) {
    throw new Error('Could not generate a valid diagram.');
  }
  svg = svg.slice(startIdx, endIdx + 6);
  // Strip any script tags, foreignObject, or inline event handlers
  svg = svg.replace(/<script[\s\S]*?<\/script>/gi, '');
  svg = svg.replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '');
  svg = svg.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  svg = svg.replace(/javascript:/gi, '');
  return svg;
}

interface YouTubeCandidate {
  video_id: string;
  title: string;
  channel: string;
  description: string;
  lengthText: string;
  publishedTime: string;
}

function isOldUpload(publishedTime: string, maxYears = 2): boolean {
  if (!publishedTime) return false;
  const match = publishedTime.match(/\b(\d+)\s*years?\s*ago/i);
  if (!match) return false;
  return Number(match[1]) > maxYears;
}

function isALevelCandidate(title: string): boolean {
  return /\b(a[\s-]*level|uace|s\.?\s*[56]\b|senior\s*(5|6|five|six))\b/i.test(title);
}

async function isYouTubeEmbeddable(videoId: string): Promise<boolean> {
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${videoId}`,
    )}&format=json`;
    const res = await fetch(oembedUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { type?: string };
    return data?.type === 'video';
  } catch {
    return false;
  }
}

async function fetchYouTubeCandidates(
  queryText: string,
  sp?: string,
): Promise<YouTubeCandidate[]> {
  const params = new URLSearchParams({ search_query: queryText });
  if (sp) params.set('sp', sp);
  const url = `https://www.youtube.com/results?${params.toString()}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
    },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) {
    throw new Error(`Video search returned status ${res.status}`);
  }
  const html = await res.text();
  const match = html.match(/var ytInitialData = (\{.*?\});<\/script>/);
  if (!match) return [];

  const data = JSON.parse(match[1]);
  const sections =
    data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
      ?.contents || [];

  const candidates: YouTubeCandidate[] = [];
  for (const section of sections) {
    const items = section?.itemSectionRenderer?.contents || [];
    for (const item of items) {
      const vr = item?.videoRenderer;
      if (!vr || !vr.videoId) continue;
      // Skip live streams or shorts-only items if possible
      const title =
        vr.title?.runs?.map((r: { text?: string }) => r.text || '').join('') || '';
      const channel =
        vr.ownerText?.runs?.map((r: { text?: string }) => r.text || '').join('') || '';
      const snippet =
        vr.detailedMetadataSnippets?.[0]?.snippetText?.runs
          ?.map((r: { text?: string }) => r.text || '')
          .join('') || '';
      const lengthText = vr.lengthText?.simpleText || '';
      const publishedTime = vr.publishedTimeText?.simpleText || '';
      if (!title || !channel || !lengthText) continue;

      candidates.push({
        video_id: String(vr.videoId),
        title,
        channel,
        description: snippet,
        lengthText,
        publishedTime,
      });
      if (candidates.length >= 12) break;
    }
    if (candidates.length >= 12) break;
  }
  return candidates;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // 1. Study Assistant: Fast streaming concept-first explanation
  app.post('/api/assistant/ask', async (req, res) => {
    const wantStream = Boolean(req.body?.stream);
    try {
      const {
        question,
        subject = 'Biology',
        history = [],
        learnerNoteContext = '',
        attachments = [],
      } = req.body || {};

      if (!question || typeof question !== 'string' || !question.trim()) {
        return res.status(400).json({ error: 'Please enter a question to explain.' });
      }

      const ai = getAiClient();

      const systemInstruction = [
        `You are Home Study, a clear, encouraging teacher for Uganda's O-Level (S1-S4) new NCDC competency-based curriculum. Subject: ${subject}.`,
        `TEACHING RULE: Never give a bare answer first. Explain the concept in plain, crisp words first, then show the worked answer.`,
        `Keep each section concise and direct (no long filler). Use these Markdown headings:`,
        `### 1. The core idea in plain words`,
        `### 2. Step-by-step explanation`,
        `### 3. The worked answer`,
        `### 4. One mistake to watch out for`,
        `### 5. Quick check for you`,
        `Use $...$ or $$...$$ LaTeX for math equations, fractions, chemical formulas, or physics units.`,
        learnerNoteContext
          ? `Prioritize these excerpts from the learner's own notes:\n---\n${String(learnerNoteContext).slice(0, 4500)}\n---`
          : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      const conversationHistory = Array.isArray(history)
        ? history.slice(-6).map((m: { role?: string; content?: string }) => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: String(m.content || '').slice(0, 3000) }],
          }))
        : [];

      const currentParts: Array<
        { text: string } | { inlineData: { mimeType: string; data: string } }
      > = [];

      if (Array.isArray(attachments)) {
        for (const att of attachments.slice(0, 3)) {
          if (att?.base64 && att?.mimeType) {
            currentParts.push({
              inlineData: {
                mimeType: String(att.mimeType),
                data: String(att.base64),
              },
            });
          } else if (att?.textContent) {
            currentParts.push({
              text: `[Attached file: ${att.name || 'note'}]\n${String(att.textContent).slice(0, 5000)}`,
            });
          }
        }
      }

      currentParts.push({ text: question.trim() });

      if (wantStream) {
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.flushHeaders?.();

        const baseContents = [...conversationHistory, { role: 'user', parts: currentParts }];
        let fullText = '';

        try {
          const streamResponse = await streamWithRetry(ai, {
            contents: baseContents,
            systemInstruction,
          });
          for await (const chunk of streamResponse) {
            const piece = chunk.text || '';
            if (piece) {
              fullText += piece;
              res.write(`data: ${JSON.stringify({ chunk: piece })}\n\n`);
            }
          }
        } catch (streamErr) {
          if (!isTransientAiError(streamErr)) {
            throw streamErr;
          }
          await new Promise((r) => setTimeout(r, 300));
          const fallbackContents = fullText.trim()
            ? [
                ...baseContents,
                { role: 'model', parts: [{ text: fullText }] },
                {
                  role: 'user',
                  parts: [
                    {
                      text: 'Continue seamlessly from the exact point where you stopped, without repeating earlier sentences.',
                    },
                  ],
                },
              ]
            : baseContents;

          const fallbackStream = await ai.models.generateContentStream({
            model: MODEL_TEXT,
            contents: fallbackContents,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          });
          for await (const chunk of fallbackStream) {
            const piece = chunk.text || '';
            if (piece) {
              fullText += piece;
              res.write(`data: ${JSON.stringify({ chunk: piece })}\n\n`);
            }
          }
        }

        if (!fullText.trim()) {
          res.write(`data: ${JSON.stringify({ error: 'The assistant returned an empty reply.' })}\n\n`);
        } else {
          res.write(`data: ${JSON.stringify({ done: true, answer: fullText.trim() })}\n\n`);
        }
        return res.end();
      }

      const response = await generateWithRetry(ai, {
        preferredModel: MODEL_FAST,
        contents: [...conversationHistory, { role: 'user', parts: currentParts }],
        config: { systemInstruction },
      });

      const answer = response.text?.trim();
      if (!answer) {
        return res.status(502).json({ error: 'The assistant returned an empty reply.' });
      }

      res.json({ answer });
    } catch (err) {
      const message = formatAiError(err, 'Assistant request failed.');
      if (wantStream && res.headersSent) {
        res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
        return res.end();
      }
      res.status(500).json({ error: message });
    }
  });

  // 2. Study Assistant: Draw a clean textbook SVG diagram for the concept
  app.post('/api/assistant/diagram', async (req, res) => {
    try {
      const { concept, subject = 'Biology' } = req.body || {};
      if (!concept || typeof concept !== 'string' || !concept.trim()) {
        return res.status(400).json({ error: 'A concept is required to draw a diagram.' });
      }

      const ai = getAiClient();
      const response = await generateWithRetry(ai, {
        preferredModel: MODEL_TEXT,
        contents: `Create a clean, textbook-grade educational SVG diagram illustrating "${concept.trim()}" for Uganda O-Level ${subject}.`,
        config: {
          systemInstruction: [
            `You design crisp, clear educational diagrams in pure SVG for secondary school textbooks.`,
            `Return JSON matching the schema with "caption" (1 short sentence) and "svg" (a valid standalone <svg viewBox="0 0 640 360" xmlns="http://www.w3.org/2000/svg">...</svg>).`,
            `Visual rules:`,
            `- Warm cream background rect (#FAF7F2) with subtle rounded border (#E2DCD0).`,
            `- Use deep forest green (#1A3832) for main labels and structural outlines, warm amber (#D97706) for key highlights/energy/arrows, and slate blue (#0284C7) for secondary flows/water/reference lines.`,
            `- Include a clear title at top left, well-spaced graphical shapes/arrows/axes, and readable text labels (font-family="sans-serif", font-size 12-15, never overlapping).`,
            `- Do NOT include <script>, <foreignObject>, or external image links.`,
          ].join('\n'),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              caption: { type: Type.STRING },
              svg: { type: Type.STRING },
            },
            required: ['caption', 'svg'],
          },
        },
      });

      const parsed = safeParseJson<{ caption?: string; svg?: string }>(response.text, {});
      const cleanSvg = sanitizeSvg(String(parsed.svg || ''));

      res.json({
        caption: String(parsed.caption || `Concept diagram: ${concept.trim()}`),
        svg: cleanSvg,
      });
    } catch (err) {
      const message = formatAiError(err, 'Diagram generation failed.');
      res.status(500).json({ error: message });
    }
  });

  // 3. Study Notes: Generate comprehensive plain-words syllabus notes
  app.post('/api/notes/generate', async (req, res) => {
    try {
      const { concept, subject = 'Biology' } = req.body || {};
      if (!concept || typeof concept !== 'string' || !concept.trim()) {
        return res.status(400).json({ error: 'Type the concept you need notes for.' });
      }

      const ai = getAiClient();
      const response = await generateWithRetry(ai, {
        preferredModel: MODEL_FAST,
        contents: `Write complete, plain-language Uganda O-Level (${subject}) study notes for: "${concept.trim()}".`,
        config: {
          systemInstruction: [
            `You prepare clear, printable O-Level study notes aligned with Uganda's NCDC competency-based new curriculum.`,
            `Return JSON with "title" (concise topic heading) and "content" (well-structured Markdown).`,
            `Structure "content" with these sections:`,
            `## The big idea`,
            `## Key facts and principles`,
            `## Worked example`,
            `## Everyday connection in Uganda`,
            `## Self-check questions (with brief answers)`,
            `Use $...$ or $$...$$ LaTeX for formulas where needed. Keep language simple, accurate, and easy to revise offline.`,
          ].join('\n'),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              content: { type: Type.STRING },
            },
            required: ['title', 'content'],
          },
        },
      });

      const parsed = safeParseJson<{ title?: string; content?: string }>(response.text, {});
      if (!parsed.title || !parsed.content) {
        return res.status(502).json({ error: 'Notes could not be generated cleanly.' });
      }

      res.json({
        note: {
          title: String(parsed.title).slice(0, 150),
          concept: concept.trim().slice(0, 150),
          subject: String(subject),
          content: String(parsed.content),
        },
      });
    } catch (err) {
      const message = formatAiError(err, 'Could not generate study notes.');
      res.status(500).json({ error: message });
    }
  });

  // 4. Daily Plan: Build my day with realistic study blocks
  app.post('/api/plan/draft', async (req, res) => {
    try {
      const { subjects = [], startTime = '16:00', minutesAvailable = 120, goal = '' } =
        req.body || {};

      if (!Array.isArray(subjects) || subjects.length === 0) {
        return res.status(400).json({ error: 'Choose at least one subject.' });
      }

      const totalMins = Math.max(30, Math.min(360, Number(minutesAvailable) || 120));
      const ai = getAiClient();

      const response = await generateWithRetry(ai, {
        preferredModel: MODEL_FAST,
        contents: [
          `Draft a realistic today study plan for a Uganda O-Level learner.`,
          `Subjects: ${subjects.slice(0, 4).join(', ')}.`,
          `Start time: ${startTime}. Total study time available: ${totalMins} minutes.`,
          goal ? `Learner's goal for today: ${goal}` : '',
        ]
          .filter(Boolean)
          .join('\n'),
        config: {
          systemInstruction: [
            `Split the available minutes into focused 30 to 50 minute study blocks covering the selected subjects.`,
            `Use realistic Uganda O-Level topics for each block title and a concrete 1-sentence focusNote explaining what to practice or understand first.`,
            `Leave a 5 or 10 minute gap between blocks when there are 2 or more blocks. Format startTime strictly as HH:MM (24-hour).`,
          ].join('\n'),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                subject: { type: Type.STRING },
                startTime: { type: Type.STRING },
                durationMinutes: { type: Type.INTEGER },
                focusNote: { type: Type.STRING },
              },
              required: ['title', 'subject', 'startTime', 'durationMinutes', 'focusNote'],
            },
          },
        },
      });

      const blocks = safeParseJson<Array<Record<string, unknown>>>(response.text, []);
      if (!Array.isArray(blocks) || blocks.length === 0) {
        return res.status(502).json({ error: 'Could not draft a study plan.' });
      }

      const normalized = blocks.slice(0, 8).map((b: Record<string, unknown>) => ({
        title: String(b.title || 'Focused revision').slice(0, 140),
        subject: String(b.subject || subjects[0] || 'Biology').slice(0, 80),
        startTime: /^\d{2}:\d{2}$/.test(String(b.startTime || ''))
          ? String(b.startTime)
          : String(startTime),
        durationMinutes: Math.max(
          15,
          Math.min(120, Math.round(Number(b.durationMinutes) || 45)),
        ),
        focusNote: String(b.focusNote || '').slice(0, 450),
      }));

      res.json({ blocks: normalized });
    } catch (err) {
      const message = formatAiError(err, 'Plan drafting failed.');
      res.status(500).json({ error: message });
    }
  });

  // 5. Video Lessons: Real YouTube search + Gemini O-Level curation
  app.post('/api/videos/search', async (req, res) => {
    try {
      const { concept, subject = 'Biology' } = req.body || {};
      if (!concept || typeof concept !== 'string' || !concept.trim()) {
        return res.status(400).json({ error: 'Type the concept you want lessons for.' });
      }

      const cleanConcept = concept.trim();
      const [
        thisYearNewCurrRes,
        thisYearOLevelRes,
        allTimeNewCurrRes,
        s1ToS4Res,
      ] = await Promise.allSettled([
        // sp=EgIIBQ== filters YouTube search results to uploads from this year
        fetchYouTubeCandidates(
          `${cleanConcept} ${subject} Uganda new curriculum`,
          'EgIIBQ==',
        ),
        fetchYouTubeCandidates(
          `${cleanConcept} ${subject} Uganda O level`,
          'EgIIBQ==',
        ),
        fetchYouTubeCandidates(
          `${cleanConcept} ${subject} Uganda new curriculum O level`,
        ),
        fetchYouTubeCandidates(
          `${cleanConcept} ${subject} S1 S2 S3 S4 Uganda`,
        ),
      ]);

      const merged: YouTubeCandidate[] = [];
      const seenIds = new Set<string>();
      const pushUnique = (list: YouTubeCandidate[]) => {
        for (const item of list) {
          if (!seenIds.has(item.video_id)) {
            seenIds.add(item.video_id);
            merged.push(item);
          }
        }
      };

      if (thisYearNewCurrRes.status === 'fulfilled') pushUnique(thisYearNewCurrRes.value);
      if (thisYearOLevelRes.status === 'fulfilled') pushUnique(thisYearOLevelRes.value);
      if (allTimeNewCurrRes.status === 'fulfilled') pushUnique(allTimeNewCurrRes.value);
      if (s1ToS4Res.status === 'fulfilled') pushUnique(s1ToS4Res.value);

      if (merged.length < 6) {
        try {
          const fallback = await fetchYouTubeCandidates(
            `${cleanConcept} ${subject} O level UCE`,
          );
          pushUnique(fallback);
        } catch {
          // Keep whatever candidates we already found
        }
      }

      if (merged.length === 0) {
        return res.json({ videos: [] });
      }

      // Drop A-Level (S5/S6/UACE) videos unless there are very few O-Level candidates
      const oLevelOnly = merged.filter((c) => !isALevelCandidate(c.title));
      const levelFiltered = oLevelOnly.length >= 4 ? oLevelOnly : merged;

      // Prefer recent uploads (<= 3 years old, sorted with this-year uploads first); relax to <= 5y only if needed
      const recentThreeYears = levelFiltered.filter((c) => !isOldUpload(c.publishedTime, 3));
      const recentFiveYears = levelFiltered.filter((c) => !isOldUpload(c.publishedTime, 5));
      const pool =
        recentThreeYears.length >= 6
          ? recentThreeYears
          : recentFiveYears.length >= 4
            ? recentFiveYears
            : levelFiltered;

      // Verify in-app embeddability via YouTube oEmbed so disabled-embed videos never break the player
      const toCheck = pool.slice(0, 24);
      const embedChecks = await Promise.all(
        toCheck.map(async (c) => ({
          candidate: c,
          embeddable: await isYouTubeEmbeddable(c.video_id),
        })),
      );
      const embeddable = embedChecks
        .filter((entry) => entry.embeddable)
        .map((entry) => entry.candidate)
        .slice(0, 15);

      if (embeddable.length === 0) {
        return res.json({ videos: [] });
      }

      const ai = getAiClient();
      const response = await generateWithRetry(ai, {
        preferredModel: MODEL_FAST,
        contents: [
          `Select up to 6 genuinely relevant, embeddable video lessons from these real YouTube results for a Ugandan learner studying "${cleanConcept}" in ${subject} under Uganda's New O-Level Competency-Based Curriculum (NCDC / CBC / UCE, S1–S4).`,
          JSON.stringify(embeddable),
        ].join('\n\n'),
        config: {
          systemInstruction: [
            `Only select video_id values that exist verbatim in the provided list. Never invent or alter a video_id.`,
            `STRICT RELEVANCE: Only include videos that actually teach "${cleanConcept}" (or a broader ${subject} UCE revision lesson that directly covers it). Never include off-topic videos just to reach 6 results.`,
            `CURRICULUM & RECENCY PRIORITY: Strongly prioritize RECENT uploads (days/weeks/months ago, or 1-2 years ago in publishedTime) and Ugandan teachers/channels covering Uganda's New Curriculum O-Level (S1-S4, NCDC, CBC, UCE).`,
            `Exclude A-Level (S.5, S.6, UACE) videos if O-Level matches exist.`,
            `For each selected video, write a short "why" (1-2 sentences explaining how it matches "${cleanConcept}" for a Ugandan O-Level learner) and a clean "description" summarizing what the learner will understand.`,
          ].join('\n'),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                video_id: { type: Type.STRING },
                why: { type: Type.STRING },
                description: { type: Type.STRING },
              },
              required: ['video_id', 'why', 'description'],
            },
          },
        },
      });

      const curated = safeParseJson<
        Array<{ video_id: string; why: string; description: string }>
      >(response.text, []);

      const byId = new Map(embeddable.map((c) => [c.video_id, c]));
      const videos = curated
        .filter((item) => byId.has(item.video_id))
        .slice(0, 6)
        .map((item) => {
          const orig = byId.get(item.video_id)!;
          return {
            video_id: orig.video_id,
            title: orig.title,
            channel: orig.channel,
            lengthText: orig.lengthText,
            publishedTime: orig.publishedTime,
            why: String(item.why || orig.description || 'Clear concept walkthrough.'),
            description: String(item.description || orig.description || ''),
          };
        });

      // Fallback if curation returned empty even though embeddable candidates exist
      const finalVideos =
        videos.length > 0
          ? videos
          : embeddable.slice(0, 6).map((c) => ({
              video_id: c.video_id,
              title: c.title,
              channel: c.channel,
              lengthText: c.lengthText,
              publishedTime: c.publishedTime,
              why: `Recommended recent O-Level lesson on ${cleanConcept} (${c.lengthText}).`,
              description: c.description || `Lesson by ${c.channel}`,
            }));

      res.json({ videos: finalVideos });
    } catch (err) {
      const message = formatAiError(err, 'Video search failed.');
      res.status(500).json({ error: message });
    }
  });

  // 6. My Notes (Uploads): Extract readable study text from PDF, image, or text file
  app.post('/api/uploads/extract', async (req, res) => {
    try {
      const { fileName, mimeType, base64, textContent, subject = 'Biology', title } =
        req.body || {};

      if (!fileName) {
        return res.status(400).json({ error: 'Choose a file to add.' });
      }

      const lower = String(fileName).toLowerCase();
      let kind: 'pdf' | 'image' | 'text' = 'text';
      if (lower.endsWith('.pdf') || mimeType === 'application/pdf') {
        kind = 'pdf';
      } else if (
        String(mimeType || '').startsWith('image/') ||
        /\.(png|jpe?g|webp)$/.test(lower)
      ) {
        kind = 'image';
      }

      let extractedText = '';

      if (kind === 'text' && typeof textContent === 'string') {
        extractedText = textContent.trim();
      } else if (base64 && mimeType) {
        const ai = getAiClient();
        const response = await generateWithRetry(ai, {
          preferredModel: MODEL_FAST,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: String(mimeType),
                  data: String(base64),
                },
              },
              {
                text: 'Transcribe and extract all legible study text, headings, formulas, and definitions from this student note or handout cleanly in Markdown. Do not invent content that is not present.',
              },
            ],
          },
        });
        extractedText = (response.text || '').trim();
      }

      if (!extractedText) {
        return res.status(422).json({
          error: 'No readable text could be extracted from that file. Try a clearer photo or PDF.',
        });
      }

      const cleanTitle =
        (typeof title === 'string' && title.trim()) ||
        String(fileName).replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');

      res.json({
        note: {
          title: cleanTitle.slice(0, 150),
          subject: String(subject),
          fileName: String(fileName).slice(0, 175),
          kind,
          extractedText: extractedText.slice(0, 38000),
          chars: extractedText.length,
        },
      });
    } catch (err) {
      const message = formatAiError(err, 'Could not read that file.');
      res.status(500).json({ error: message });
    }
  });

  // 7. UNEB Scenarios: Gather UNEB O-Level new curriculum scenario questions via Google Search
  app.post('/api/scenarios/search', async (req, res) => {
    try {
      const { topic, subject = 'Biology' } = req.body || {};
      if (!topic || typeof topic !== 'string' || !topic.trim()) {
        return res.status(400).json({ error: 'Enter a topic to search for scenario questions.' });
      }

      const cleanTopic = topic.trim();
      const ai = getAiClient();
      const promptContents = [
        `Use Google Search to find current UNEB UCE O-Level New Curriculum (NCDC Competency-Based Curriculum, 2024–2026) scenario items, assessment items, sample papers, and mock scenario questions on "${cleanTopic}" in ${subject} (S1–S4).`,
        `Compile 3 to 4 realistic UNEB-style O-Level scenario questions for "${cleanTopic}" (${subject}).`,
      ].join('\n\n');

      const systemInstruction = [
        `You compile authentic UNEB UCE O-Level New Curriculum (Uganda NCDC competency-based) scenario assessment items.`,
        `Each item MUST present a realistic Ugandan everyday-life scenario (e.g. home, school garden, community clinic, trading centre, farm, workshop) followed by clear competency-based Task prompts (e.g. (a), (b), (c)).`,
        `Use $...$ or $$...$$ LaTeX for math equations, formulas, or units.`,
        `Format EVERY item strictly using this block delimiter so it parses cleanly:`,
        `===ITEM===`,
        `TITLE: <Short descriptive title for the scenario item>`,
        `QUESTION:`,
        `<Full scenario story/context and the Task(s) for the learner>`,
        `GUIDE:`,
        `<Concise expected response / scoring points / worked steps>`,
        `===END_ITEM===`,
        `Do not add intro or outro text outside the ===ITEM=== blocks.`,
      ].join('\n');

      let response;
      let searchMode: 'google_search' | 'curriculum_fallback' = 'google_search';
      let searchNotice = '';

      try {
        response = await ai.models.generateContent({
          model: MODEL_TEXT,
          contents: promptContents,
          config: {
            tools: [{ googleSearch: {} }],
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction,
          },
        });
      } catch (searchErr) {
        const errMsg = searchErr instanceof Error ? searchErr.message : String(searchErr);
        const isQuotaError =
          errMsg.includes('429') || errMsg.includes('RESOURCE_EXHAUSTED');
        if (!isQuotaError) {
          throw searchErr;
        }
        searchMode = 'curriculum_fallback';
        searchNotice =
          'Google Search grounding reached its free-tier quota on the current API key (select a billing-enabled key in Settings > Secrets for live Google Search sources). Showing UNEB new-curriculum practice scenarios instead.';
        response = await generateWithRetry(ai, {
          preferredModel: MODEL_TEXT,
          contents: [
            `Generate 3 to 4 authentic UNEB UCE O-Level New Curriculum (NCDC Competency-Based Curriculum, S1–S4) scenario items and expected responses on "${cleanTopic}" in ${subject}.`,
          ].join('\n\n'),
          config: { systemInstruction },
        });
      }

      const rawText = (response.text || '').trim();
      if (!rawText) {
        return res.status(502).json({ error: 'Could not gather scenario questions just now.' });
      }

      const parsedItems: Array<{ title: string; scenario: string; scoringGuide: string }> = [];
      const blockRegex = /===ITEM===([\s\S]*?)===END_ITEM===/g;
      let match: RegExpExecArray | null;
      while ((match = blockRegex.exec(rawText)) !== null) {
        const block = match[1].trim();
        const titleMatch = block.match(/TITLE:\s*(.+)/);
        const qSplit = block.split(/\bQUESTION:\s*/i);
        if (qSplit.length >= 2) {
          const afterQ = qSplit.slice(1).join('QUESTION:');
          const gSplit = afterQ.split(/\bGUIDE:\s*/i);
          const scenarioText = (gSplit[0] || '').trim();
          const guideText = (gSplit.slice(1).join('GUIDE:') || '').trim();
          const itemTitle = (titleMatch?.[1] || `${cleanTopic} Scenario`).trim();
          if (scenarioText) {
            parsedItems.push({
              title: itemTitle,
              scenario: scenarioText,
              scoringGuide: guideText,
            });
          }
        }
      }

      // Fallback parser in case output used Markdown headings instead of ===ITEM=== blocks
      if (parsedItems.length === 0) {
        const chunks = rawText.split(/(?=^#{1,3}\s+(?:Item|Scenario)\s+\d+)/im).filter((s) => s.trim());
        if (chunks.length > 0) {
          chunks.forEach((chunk, idx) => {
            const lines = chunk.trim().split('\n');
            const heading = lines[0].replace(/^#{1,3}\s*/, '').trim();
            const body = lines.slice(1).join('\n').trim();
            const guideSplit = body.split(/^#{2,4}\s*(?:Expected Response|Scoring Guide|Marking Guide)[^\n]*\n/im);
            parsedItems.push({
              title: heading || `${cleanTopic} Scenario ${idx + 1}`,
              scenario: (guideSplit[0] || body).trim(),
              scoringGuide: (guideSplit[1] || '').trim(),
            });
          });
        } else {
          parsedItems.push({
            title: `UNEB ${subject} Scenario: ${cleanTopic}`,
            scenario: rawText,
            scoringGuide: '',
          });
        }
      }

      // Extract deduplicated Google Search grounding sources
      const groundingChunks =
        response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const seenUris = new Set<string>();
      const sources: Array<{ title: string; uri: string }> = [];
      for (const chunk of groundingChunks) {
        const web = (chunk as { web?: { uri?: string; title?: string } })?.web;
        if (web?.uri && !seenUris.has(web.uri)) {
          seenUris.add(web.uri);
          sources.push({
            title: (web.title || web.uri).trim(),
            uri: web.uri,
          });
        }
      }

      res.json({
        items: parsedItems.slice(0, 5),
        sources: sources.slice(0, 8),
        searchMode,
        searchNotice,
      });
    } catch (err) {
      const message = formatAiError(err, 'Scenario search failed.');
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Home Study server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

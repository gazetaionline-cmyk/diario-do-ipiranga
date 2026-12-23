export interface ModerationResult {
  needsHumanReview: boolean;
  reason?: string;
  suggestedTitle?: string;
  suggestedBody?: string;
}

const SUSPICIOUS_PATTERNS = [
  /pix\s*antecipado/i,
  /urubu\s*do\s*pix/i,
  /dinheiro\s*f[aá]cil/i,
  /renda\s*extra\s*garantida/i,
  /bit\.ly|tinyurl\.com|t\.me\//i,
  /sem\s*proced[eê]ncia|clonado/i,
];

/**
 * IA Revisora / Moderação Automática de Anúncios:
 * - Verifica palavras proibidas e padrões suspeitos;
 * - Opcionalmente usa Gemini API para revisar clareza e risco editorial.
 */
export async function reviewAdSubmission(params: {
  title: string;
  body: string;
  advertiserName: string;
  forbiddenWords: string[];
  geminiApiKey?: string;
}): Promise<ModerationResult> {
  const { title, body, advertiserName, forbiddenWords, geminiApiKey } = params;
  const fullText = `${advertiserName} ${title} ${body}`;
  const lower = fullText.toLowerCase();

  const matchedWord = forbiddenWords.find(
    (w) => w.trim() && lower.includes(w.trim().toLowerCase())
  );
  if (matchedWord) {
    return {
      needsHumanReview: true,
      reason: `Termo sinalizado pela moderação automática: "${matchedWord}". Encaminhado para revisão humana.`,
    };
  }

  const matchedPattern = SUSPICIOUS_PATTERNS.find((rx) => rx.test(fullText));
  if (matchedPattern) {
    return {
      needsHumanReview: true,
      reason:
        'Conteúdo com padrão comercial suspeito (link encurtado ou promessa financeira). Encaminhado para aprovação humana.',
    };
  }

  if (!geminiApiKey?.trim()) {
    return { needsHumanReview: false };
  }

  try {
    const prompt = `Você é a IA revisora do jornal "Diário do Ipiranga".
Analise o anúncio abaixo quanto a risco (fraude, golpe, conteúdo impróprio, ilegalidade) e clareza.
Responda APENAS JSON válido:
{
  "risk": "low" | "high",
  "reason": "motivo curto se high",
  "suggestedTitle": "título corrigido e claro",
  "suggestedBody": "texto corrigido mantendo o sentido original"
}
Título: ${title}
Texto: ${body}`;

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${encodeURIComponent(
        geminiApiKey.trim()
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json' },
        }),
      }
    );

    if (!res.ok) return { needsHumanReview: false };
    const data = await res.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) return { needsHumanReview: false };
    const parsed = JSON.parse(raw);

    if (parsed.risk === 'high') {
      return {
        needsHumanReview: true,
        reason: parsed.reason || 'Sinalizado pela IA revisora para aprovação humana.',
      };
    }

    return {
      needsHumanReview: false,
      suggestedTitle: parsed.suggestedTitle,
      suggestedBody: parsed.suggestedBody,
    };
  } catch {
    return { needsHumanReview: false };
  }
}

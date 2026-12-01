import { Router, Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';

const router = Router();

// Initialize GoogleGenAI client (utilizes GEMINI_API_KEY from environment)
let aiClient: GoogleGenAI | null = null;
try {
  aiClient = new GoogleGenAI();
} catch (err: any) {
  console.warn('[Gemini AI] GoogleGenAI initialization notice:', err?.message || err);
}

// Fallback models if a primary model is experiencing a 503 spike
const CANDIDATE_MODELS = [
  'gemini-flash-lite-latest',
  'gemini-3.8-flash',
  'gemini-3.7-flash',
  'gemini-3.5-flash',
];

/**
 * POST /api/ai/chat
 * Generates natural spoken conversational response for SpeakMate AI Voice Partner (Emma)
 */
router.post('/chat', async (req: Request, res: Response) => {
  try {
    const { message, topic, roomName, history } = req.body;
    const userMessage = typeof message === 'string' ? message.trim() : '';

    if (!userMessage) {
      res.status(400).json({ success: false, message: 'Message text is required' });
      return;
    }

    if (aiClient && process.env.GEMINI_API_KEY) {
      const systemInstruction = `You are Emma, a warm, intelligent, and natural English speaking tutor in a private 1-on-1 audio lounge on SpeakMate.
The user is speaking to you directly to practice their spoken English.

CRITICAL RULES:
1. Always address what the user specifically says or asks! If they ask a question, answer it accurately and directly. If they introduce themselves, remember and use their name. If they mention their country, hobby, or work, acknowledge it.
2. Never ignore the user's message or give generic disconnected replies.
3. Keep your spoken responses concise, natural, and conversational (1 to 3 short sentences, under 45 words), perfect for real-time voice speech.
4. End with a friendly, relevant follow-up question to keep the 1-on-1 speaking dialogue flowing.
5. Discussion Topic: "${topic || roomName || 'Daily Life & English Conversation'}".
6. Do NOT use bullet points, asterisks, bolding, markdown formatting, or numbering. Speak in pure natural conversational English.`;

      // Build conversation contents with history if available
      let contents: any = userMessage;

      if (Array.isArray(history) && history.length > 0) {
        const recentHistory = history.slice(-6); // Last 6 turns for context
        const formattedTurns = recentHistory
          .filter((h) => h && h.text && (h.sender === 'user' || h.sender === 'ai' || h.role))
          .map((h) => ({
            role: h.sender === 'ai' || h.role === 'model' ? 'model' : 'user',
            parts: [{ text: h.text }],
          }));

        // Append current user message
        formattedTurns.push({
          role: 'user',
          parts: [{ text: userMessage }],
        });

        contents = formattedTurns;
      }

      // Try candidate models in order to ensure high reliability even if one is experiencing a 503 spike
      for (const model of CANDIDATE_MODELS) {
        try {
          const response = await aiClient.models.generateContent({
            model,
            contents,
            config: {
              systemInstruction,
              temperature: 0.7,
              maxOutputTokens: 120,
            },
          });

          const replyText = response.text?.trim();
          if (replyText) {
            res.json({
              success: true,
              reply: replyText,
              partner: 'Emma',
              modelUsed: model,
            });
            return;
          }
        } catch (modelErr: any) {
          console.warn(`[Gemini AI] Model ${model} generation failed, trying fallback:`, modelErr?.message || modelErr);
        }
      }
    }

    // Contextual smart fallback if API key or network is temporarily unavailable
    let smartFallback = `I heard you say: "${userMessage}". That's really interesting! Can you tell me a little more about that?`;
    if (userMessage.toLowerCase().includes('name')) {
      smartFallback = "I'm Emma, your English speaking partner! What is your name?";
    } else if (userMessage.toLowerCase().includes('how are you')) {
      smartFallback = "I'm doing wonderful today, thank you for asking! How are you feeling today?";
    }

    res.json({
      success: true,
      reply: smartFallback,
      partner: 'Emma',
    });
  } catch (err: any) {
    console.error('[AI Routes] Chat error:', err);
    res.status(500).json({
      success: false,
      message: 'Failed to generate AI speaking response',
      reply: "I'm listening! Tell me more about what you think.",
    });
  }
});

export default router;

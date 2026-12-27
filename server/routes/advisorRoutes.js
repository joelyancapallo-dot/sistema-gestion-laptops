const express = require('express');
const router = express.Router();

/**
 * POST /api/advisor/ai-verdict
 * Endpoint opcional para consultar una IA en vivo (Gemini u OpenAI) si el propietario
 * configuró GEMINI_API_KEY o OPENAI_API_KEY en su archivo .env.
 * Si no hay clave configurada, devuelve { configured: false } para que el frontend
 * ofrezca los accesos directos con 1 clic a Gemini / ChatGPT.
 */
router.post('/ai-verdict', async (req, res) => {
  try {
    const prompt = String(req.body?.prompt || '').trim();
    if (!prompt) {
      return res.status(400).json({ error: 'Se requiere una consulta válida.' });
    }

    const geminiKey = process.env.GEMINI_API_KEY;
    const openaiKey = process.env.OPENAI_API_KEY;

    if (geminiKey) {
      const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`;
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.4,
            maxOutputTokens: 600
          }
        })
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error?.message || 'Error consultando Gemini API');
      }

      const text =
        data?.candidates?.[0]?.content?.parts
          ?.map((p) => p.text)
          .filter(Boolean)
          .join('\n') || '';

      return res.json({
        configured: true,
        provider: 'Google Gemini',
        verdict: text.trim()
      });
    }

    if (openaiKey) {
      const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openaiKey}`
        },
        body: JSON.stringify({
          model,
          temperature: 0.4,
          max_tokens: 600,
          messages: [
            {
              role: 'system',
              content: 'Eres un asesor técnico imparcial de laptops en Perú. Responde en español claro, directo y honesto.'
            },
            { role: 'user', content: prompt }
          ]
        })
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error?.message || 'Error consultando OpenAI API');
      }

      const text = data?.choices?.[0]?.message?.content || '';
      return res.json({
        configured: true,
        provider: 'OpenAI ChatGPT',
        verdict: text.trim()
      });
    }

    return res.json({
      configured: false,
      message:
        'Para respuestas directas aquí puedes agregar GEMINI_API_KEY u OPENAI_API_KEY en .env. Mientras tanto, usa "Abrir en ChatGPT" o "Copiar y Abrir Gemini" con 1 clic.'
    });
  } catch (err) {
    console.error('[Advisor AI] Error:', err.message);
    return res.status(500).json({
      configured: false,
      error: 'No se pudo obtener respuesta directa de la IA en este momento.'
    });
  }
});

module.exports = router;

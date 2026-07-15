const outputText = (payload) => payload.output_text || payload.output
  ?.flatMap((item) => item.content || [])
  .filter((item) => item.type === 'output_text')
  .map((item) => item.text)
  .join('\n')

export default async function handler(request, response) {
  if (request.method !== 'POST') return response.status(405).json({ error: 'Método no permitido' })
  if (!process.env.OPENAI_API_KEY) return response.status(503).json({ error: 'Falta OPENAI_API_KEY en el entorno de Vercel' })

  const body = typeof request.body === 'string' ? JSON.parse(request.body || '{}') : request.body || {}
  const question = String(body.question || '').trim().slice(0, 2400)
  if (!question) return response.status(400).json({ error: 'Escribe una pregunta para HidroManager' })

  const context = JSON.stringify({ advice: body.advice || null, fleet: Array.isArray(body.fleet) ? body.fleet.slice(0, 6) : [] })
  try {
    const upstream = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || 'gpt-5-mini',
        max_output_tokens: 700,
        instructions: 'Eres HidroManager, asesor de escenarios hidroeléctricos para Ecuador. Responde en español claro y conciso. Usa exclusivamente el contexto operacional recibido; distingue hechos observados, predicciones y supuestos. Para escenarios hipotéticos explica impactos en caudal, embalses, vertimientos y operación de centrales de pasada. Propón pasos de verificación, no órdenes de despacho. Nunca inventes cotas, caudales o restricciones que no estén en el contexto. Cierra con que CENACE y los protocolos de seguridad deben validar cualquier decisión.',
        input: `Pregunta del operador:\n${question}\n\nContexto operacional disponible (JSON):\n${context}`,
      }),
    })
    const payload = await upstream.json()
    if (!upstream.ok) throw new Error(payload.error?.message || `OpenAI respondió ${upstream.status}`)
    const answer = outputText(payload)
    if (!answer) throw new Error('La respuesta del modelo no contenía texto')
    response.status(200).json({ answer })
  } catch (error) {
    response.status(502).json({ error: error.message || 'No se pudo consultar HidroManager' })
  }
}

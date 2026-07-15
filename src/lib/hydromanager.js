const directKey = import.meta.env.VITE_OPENAI_API_KEY

const textFrom = (payload) => payload.output_text || payload.output
  ?.flatMap((item) => item.content || [])
  .filter((item) => item.type === 'output_text')
  .map((item) => item.text)
  .join('\n')

async function readAnswer(response) {
  const payload = await response.json().catch(() => ({}))
  const answer = payload.answer || textFrom(payload)
  if (!response.ok || !answer) throw new Error(payload.error?.message || payload.error || 'HidroManager no devolvió una respuesta')
  return answer
}

export async function askHidroManager({ question, advice, fleet }) {
  const request = { question, advice, fleet }
  try {
    const response = await fetch('/api/hydro-manager', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    })
    return await readAnswer(response)
  } catch (serverError) {
    if (!directKey) throw serverError
    const context = JSON.stringify({ advice, fleet })
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${directKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: import.meta.env.VITE_OPENAI_MODEL || 'gpt-5-mini',
        max_output_tokens: 700,
        instructions: 'Eres HidroManager, asesor de escenarios hidroeléctricos para Ecuador. Responde en español claro, separa hechos, predicción y supuestos. No inventes cifras y no emitas órdenes de despacho; indica que CENACE debe validar cualquier decisión.',
        input: `Pregunta del operador:\n${question}\n\nContexto operacional disponible (JSON):\n${context}`,
      }),
    })
    return readAnswer(response)
  }
}

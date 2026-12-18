// Claude API from the browser with the user's own key (kept only in this device's localStorage).
const SDK = 'https://esm.sh/@anthropic-ai/sdk@1.22.0';

const SCHEMA = {
  type: 'object',
  properties: {
    schede: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          nome: { type: 'string' },
          esercizi: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                nome: { type: 'string' },
                serie: { type: 'integer' },
                ripetizioni: { type: 'integer' },
                a_tempo: { type: 'boolean' },
              },
              required: ['nome', 'serie', 'ripetizioni', 'a_tempo'],
              additionalProperties: false,
            },
          },
        },
        required: ['nome', 'esercizi'],
        additionalProperties: false,
      },
    },
  },
  required: ['schede'],
  additionalProperties: false,
};

const system = library => `Sei un personal trainer esperto. Crei o trascrivi schede di allenamento in palestra.
Rispondi solo con le schede, in italiano. Una scheda per ogni giorno/seduta distinta.
Per il nome degli esercizi usa, quando corrisponde, esattamente uno di questi nomi della libreria dell'utente:
${library.join(', ')}.
Se un esercizio non è in libreria, usa il suo nome italiano più comune.
"ripetizioni" è un numero intero (per un intervallo come 8-10 usa il valore minimo); per esercizi a tempo metti i secondi e a_tempo=true.`;

// mode 'crea': prompt is the user's goal. mode 'leggi': transcribe the attached PDF/text faithfully.
export async function aiPlans({ apiKey, prompt, pdfBase64, library, mode }) {
  const { default: Anthropic } = await import(SDK);
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  const content = [];
  if (pdfBase64) content.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: pdfBase64 } });
  content.push({ type: 'text', text: mode === 'leggi'
    ? `Trascrivi fedelmente la scheda di allenamento ${pdfBase64 ? 'contenuta nel PDF allegato' : 'seguente'}, senza inventare esercizi.${prompt ? '\n\n' + prompt : ''}`
    : `Crea una o più schede di allenamento per questo obiettivo:\n${prompt}` });
  try {
    const res = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
      system: system(library),
      messages: [{ role: 'user', content }],
    });
    if (res.stop_reason === 'refusal') throw new Error('Il modello ha rifiutato la richiesta. Prova a riformularla.');
    if (res.stop_reason === 'max_tokens') throw new Error('Risposta troppo lunga: prova con una richiesta più breve.');
    const text = res.content.find(b => b.type === 'text')?.text;
    if (!text) throw new Error('Nessuna risposta dal modello.');
    return JSON.parse(text).schede;
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error('Chiave API non valida. Controllala in Impostazioni.');
    if (e instanceof Anthropic.PermissionDeniedError) throw new Error('La chiave API non ha accesso a questo modello.');
    if (e instanceof Anthropic.RateLimitError) throw new Error('Troppe richieste: riprova tra poco.');
    if (e instanceof Anthropic.BadRequestError) throw new Error(`Richiesta non valida: ${e.message}`);
    if (e instanceof Anthropic.APIConnectionError) throw new Error('Connessione assente: l\'AI richiede internet.');
    if (e instanceof Anthropic.APIError) throw new Error(`Errore del servizio (${e.status}). Riprova.`);
    throw e;
  }
}

const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/';
// Local text extraction (no AI): works for PDFs with real text, not scans.
export async function pdfText(buf) {
  const pdfjs = await import(PDFJS + 'pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({ data: buf }).promise;
  const lines = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    let row = '', y = null;
    for (const it of tc.items) {
      const iy = Math.round(it.transform[5]);
      if (y !== null && Math.abs(iy - y) > 2) { lines.push(row); row = ''; }
      row += (row && !row.endsWith(' ') ? ' ' : '') + it.str;
      y = iy;
      if (it.hasEOL) { lines.push(row); row = ''; y = null; }
    }
    if (row) lines.push(row);
  }
  return lines.join('\n');
}

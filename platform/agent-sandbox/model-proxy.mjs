// The model gateway: the only place that holds the key of the AI service. The sandbox can ask it for
// one thing, a response from one model, and only until the budget of the ticket is used up.
import { request as httpRequest, createServer } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { pathToFileURL } from 'node:url';

export const PROVIDERS = {
  openrouter: {
    url: 'https://openrouter.ai/api/v1/responses',
    // Free models only, so that a run can never cost money.
    allows: (model) => model.endsWith(':free'),
    // OpenRouter uses the next model when one is busy. Coding models that can use tools.
    backups: ['prime-intellect/intellect-4:free', 'z-ai/glm-5.3:free'],
  },
  openai: { url: 'https://api.openai.com/v1/responses', allows: () => true, backups: [] },
};

// Tools that the AI service runs itself, such as web search or remote MCP servers, could carry data out past
// the allowlist. Only tools that run inside the sandbox may be offered to the model.
const LOCAL_TOOLS = ['function', 'custom', 'local_shell', 'shell', 'apply_patch', 'namespace'];
const MAX_BODY = 8_000_000;
const MAX_OUTPUT = 32_000;

const badTool = (tools) =>
  (tools ?? []).find(
    (tool) =>
      !LOCAL_TOOLS.includes(tool?.type) ||
      (tool.type === 'shell' && tool.environment && tool.environment.type !== 'local') ||
      (tool.type === 'namespace' && badTool(tool.tools)),
  );

/** Returns the request to send, or a reason to refuse it. */
export function prepare(text, model, backups = []) {
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return { refuse: 'not JSON' };
  }
  if (body?.model !== model) return { refuse: `model ${JSON.stringify(body?.model)}` };
  const tool = badTool(body.tools);
  if (tool) return { refuse: `tool ${JSON.stringify(tool?.type)}` };
  // Stored state, and OpenRouter's options that add web access or another model.
  const extra = ['background', 'prompt', 'conversation', 'plugins', 'models', 'route'];
  const found = extra.find((name) => body[name]);
  if (found) return { refuse: `option ${found}` };
  body.store = false;
  const others = backups.filter((name) => name !== model);
  if (others.length) body.models = others;
  delete body.service_tier; // faster tiers cost more
  body.max_output_tokens = Math.min(body.max_output_tokens ?? MAX_OUTPUT, MAX_OUTPUT);
  return { body: JSON.stringify(body) };
}

/** Tokens weighted by price: cached input costs a twentieth of input, and output five times it. */
export const weigh = ({ input = 0, cached = 0, output = 0 }) =>
  Math.round(input - cached + cached / 20 + output * 5);

export function readUsage(stream) {
  for (const line of stream.split('\n').reverse()) {
    if (!line.startsWith('data:') || !line.includes('"usage"')) continue;
    try {
      const { usage } = JSON.parse(line.slice(5)).response;
      if (usage)
        return {
          input: usage.input_tokens,
          cached: usage.input_tokens_details?.cached_tokens ?? 0,
          output: usage.output_tokens,
        };
    } catch {
      // an incomplete line
    }
  }
  return null;
}

// Free models are often busy for a moment, and Codex gives up at the first 429. So the gateway waits
// and asks again. Codex itself stops after 5 minutes without an answer.
const BUSY = [429, 502, 503];
const MAX_WAIT = 240_000;
const FIRST_WAIT = 5000;

/** How long to wait before asking again, in milliseconds. */
export function retryDelay(headers, attempt, now = Date.now(), first = FIRST_WAIT) {
  const jitter = 1 + Math.random() / 4;
  // Each wait is longer than the one before, up to a minute, even if the AI service names a shorter
  // one. Asking a busy model every few seconds only runs into the limit per minute as well.
  const patience = Math.min(first * 2 ** attempt, 60_000) * jitter;
  const seconds = Number(headers['retry-after']);
  if (seconds > 0) return Math.max(seconds * 1000 * jitter, patience);
  const reset = Number(headers['x-ratelimit-reset']); // milliseconds since 1970
  if (reset > now) return reset - now + 1000 * jitter;
  return patience;
}

/** Why the AI service refused, in fixed words only: its message can repeat part of a wrong key. */
export function reasonOf(text, headers = {}) {
  const reasons = [];
  try {
    const { metadata } = JSON.parse(text).error;
    for (const name of ['limit_source', 'error_type', 'provider_code'])
      if (/^[a-z_]{1,60}$/.test(metadata?.[name] ?? '')) reasons.push(`${name}=${metadata[name]}`);
  } catch {
    // no details
  }
  const reset = new Date(Number(headers['x-ratelimit-reset'] ?? NaN));
  if (!Number.isNaN(reset.getTime())) reasons.push(`limit resets at ${reset.toISOString()}`);
  return reasons.join(', ') || 'no reason given';
}

export function createGateway({
  key,
  model,
  backups,
  budget,
  maxRequests,
  upstream,
  maxWait = MAX_WAIT,
  firstWait = FIRST_WAIT,
}) {
  const target = new URL(upstream);
  const send = target.protocol === 'https:' ? httpsRequest : httpRequest;
  const total = { requests: 0, input: 0, cached: 0, output: 0, spent: 0, refused: 0 };

  return createServer(async (request, response) => {
    const refuse = (status, reason) => {
      console.log(`REFUSED ${reason}`);
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ error: { message: `Model gateway: ${reason}` } }));
    };
    if (request.method !== 'POST' || request.url !== '/v1/responses')
      return refuse(403, `${request.method} ${JSON.stringify(request.url)}`);

    const chunks = [];
    let size = 0;
    try {
      for await (const chunk of request) {
        if ((size += chunk.length) > MAX_BODY) return refuse(413, 'request too large');
        chunks.push(chunk);
      }
    } catch {
      return response.destroy();
    }
    if (total.requests >= maxRequests || total.spent >= budget)
      return refuse(403, 'the budget of this ticket is used up');
    const { body, refuse: reason } = prepare(
      Buffer.concat(chunks).toString('utf8'),
      model,
      backups,
    );
    if (reason) return refuse(403, reason);

    // Charge an estimate first, so that requests at the same time cannot pass the budget together.
    // The real use replaces it. If the answer breaks off, the estimate stays.
    const estimate = Math.round(size / 4) + MAX_OUTPUT;
    total.spent += estimate;
    total.requests++;
    const giveUpAt = Date.now() + maxWait;
    let outgoing;
    let timer;

    const ask = (attempt) => {
      outgoing = send(
        target,
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${key}`,
            'content-type': 'application/json',
            'content-length': Buffer.byteLength(body),
            accept: request.headers.accept ?? 'text/event-stream',
          },
        },
        (answer) => {
          const { statusCode: status, headers } = answer;
          const failed = status >= 400;
          const busy = BUSY.includes(status);
          const now = Date.now();
          const delay = busy ? retryDelay(headers, attempt, now, firstWait) : Infinity;
          const again = now + delay < giveUpAt && headers['x-should-retry'] !== 'false';
          // A busy service did no work, so only the answer counts towards the limit of the ticket.
          if (busy) total.refused++;
          if (busy && !again) total.requests--;
          if (!again) {
            response.writeHead(status, {
              'content-type': headers['content-type'] ?? 'application/json',
            });
            answer.pipe(response);
          }
          let tail = '';
          answer.on(
            'data',
            (chunk) => (tail = (tail + chunk.toString('latin1')).slice(-2_000_000)),
          );
          answer.on('end', () => {
            if (failed) console.log(`AI SERVICE ANSWERED ${status}: ${reasonOf(tail, headers)}`);
            if (again) {
              console.log(`Asking again in ${Math.round(delay / 1000)} seconds`);
              if (!response.destroyed) timer = setTimeout(ask, delay, attempt + 1);
            } else {
              const usage = readUsage(tail);
              if (usage) {
                for (const name of ['input', 'cached', 'output']) total[name] += usage[name];
                total.spent += weigh(usage) - estimate;
              } else if (failed) total.spent -= estimate;
            }
            console.log(`USAGE ${JSON.stringify(total)}`);
          });
          answer.on('error', () => response.destroy());
        },
      );
      outgoing.on('error', () =>
        response.headersSent ? response.destroy() : refuse(502, 'the AI service is not reachable'),
      );
      outgoing.end(body);
    };
    response.on('close', () => {
      clearTimeout(timer);
      outgoing.destroy();
    });
    ask(0);
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { MODEL_KEY: key, MODEL: model, BUDGET, MAX_REQUESTS, UPSTREAM } = process.env;
  const provider = PROVIDERS[process.env.PROVIDER];
  if (!key || !model || !provider) throw new Error('PROVIDER, MODEL and MODEL_KEY are needed');
  if (!provider.allows(model)) throw new Error(`${model} is not a free model`);
  createGateway({
    key,
    model,
    backups: provider.backups,
    budget: Number(BUDGET ?? 1_000_000),
    maxRequests: Number(MAX_REQUESTS ?? 40),
    upstream: UPSTREAM ?? provider.url, // UPSTREAM is for the test
  }).listen(3129, () => console.log(`Gateway ready for ${model}`));
}

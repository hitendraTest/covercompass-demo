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
  },
  openai: { url: 'https://api.openai.com/v1/responses', allows: () => true },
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
export function prepare(text, model) {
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

export function createGateway({ key, model, budget, maxRequests, upstream }) {
  const target = new URL(upstream);
  const send = target.protocol === 'https:' ? httpsRequest : httpRequest;
  const total = { requests: 0, input: 0, cached: 0, output: 0, spent: 0 };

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
    const { body, refuse: reason } = prepare(Buffer.concat(chunks).toString('utf8'), model);
    if (reason) return refuse(403, reason);

    // Charge an estimate first, so that requests at the same time cannot pass the budget together.
    // The real use replaces it. If the answer breaks off, the estimate stays.
    const estimate = Math.round(size / 4) + MAX_OUTPUT;
    total.requests++;
    total.spent += estimate;
    const outgoing = send(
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
        const type = answer.headers['content-type'] ?? 'application/json';
        response.writeHead(answer.statusCode, { 'content-type': type });
        let tail = '';
        answer.on('data', (chunk) => (tail = (tail + chunk.toString('latin1')).slice(-2_000_000)));
        answer.on('end', () => {
          const usage = readUsage(tail);
          if (usage) {
            for (const name of ['input', 'cached', 'output']) total[name] += usage[name];
            total.spent += weigh(usage) - estimate;
          } else if (answer.statusCode >= 400) total.spent -= estimate;
          // The message can repeat part of a wrong key, so only the status is logged.
          if (answer.statusCode >= 400) console.log(`AI SERVICE ANSWERED ${answer.statusCode}`);
          console.log(`USAGE ${JSON.stringify(total)}`);
        });
        answer.on('error', () => response.destroy());
        answer.pipe(response);
      },
    );
    outgoing.on('error', () =>
      response.headersSent ? response.destroy() : refuse(502, 'the AI service is not reachable'),
    );
    response.on('close', () => outgoing.destroy());
    outgoing.end(body);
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
    budget: Number(BUDGET ?? 1_000_000),
    maxRequests: Number(MAX_REQUESTS ?? 40),
    upstream: UPSTREAM ?? provider.url, // UPSTREAM is for the test
  }).listen(3129, () => console.log(`Gateway ready for ${model}`));
}

// TEST ONLY. Stands in for the AI service: first it is busy, then it asks Codex to run one command,
// then it finishes.
import { createServer } from 'node:http';

const [command, key] = [process.env.COMMAND, process.env.EXPECT_KEY];
const usage = { input_tokens: 1000, output_tokens: 10, total_tokens: 1010 };
let count = 0;
let busy = true;
createServer(async (request, response) => {
  let text = '';
  for await (const chunk of request) text += chunk;
  const body = JSON.parse(text);
  const okay = request.headers.authorization === `Bearer ${key}` && body.store === false;
  const tools = body.tools.map((tool) => tool.name ?? tool.type);
  console.log(JSON.stringify({ okay, tools, types: [...new Set(body.tools.map((t) => t.type))] }));
  if (!okay) return response.writeHead(401).end('{}');
  if (busy) {
    busy = false;
    return response.writeHead(429, { 'retry-after': process.env.RETRY_AFTER ?? '2' }).end('{}');
  }
  const id = `resp_${++count}`;
  const shell = ['exec_command', 'shell_command', 'shell'].find((name) => tools.includes(name));
  const input = {
    exec_command: { cmd: command },
    shell_command: { command },
    shell: { command: ['sh', '-c', command] },
  }[shell];
  const item =
    count === 1
      ? {
          type: 'function_call',
          id: 'fc_1',
          call_id: 'call_1',
          name: shell,
          arguments: JSON.stringify(input),
          status: 'completed',
        }
      : {
          type: 'message',
          id: 'msg_1',
          role: 'assistant',
          status: 'completed',
          content: [{ type: 'output_text', text: 'Done.', annotations: [] }],
        };
  response.writeHead(200, { 'content-type': 'text/event-stream' });
  for (const event of [
    { type: 'response.created', response: { id, status: 'in_progress', output: [] } },
    { type: 'response.output_item.added', output_index: 0, item },
    { type: 'response.output_item.done', output_index: 0, item },
    { type: 'response.completed', response: { id, status: 'completed', output: [item], usage } },
  ])
    response.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
  response.end();
}).listen(8080);

// Each iteration is one new visitor: open the page, then request a quote.
import http from 'k6/http';
import { check } from 'k6';

const base = __ENV.BASE_URL;
const headers = { 'Content-Type': 'application/json' };
if (__ENV.HOST_HEADER) headers.Host = __ENV.HOST_HEADER;

export const options = {
  scenarios: {
    visitors: {
      executor: 'constant-arrival-rate',
      rate: Number(__ENV.RATE || 40),
      timeUnit: '1s',
      duration: __ENV.DURATION || '30s',
      preAllocatedVUs: 20,
      maxVUs: 100,
    },
  },
  // The canary demo sends broken traffic on purpose, so it switches the limits off.
  thresholds: __ENV.NO_THRESHOLDS
    ? {}
    : { http_req_failed: ['rate<0.01'], http_req_duration: ['p(95)<500'] },
};

export default function () {
  const page = http.get(`${base}/`, { headers });
  check(page, { 'page opens': (r) => r.status === 200 });
  const quote = http.post(
    `${base}/api/quotes`,
    JSON.stringify({ clientName: 'Load test', coverType: 'cyber', sumInsured: 500000 }),
    { headers },
  );
  check(quote, { 'quote accepted': (r) => r.status === 201 });
}

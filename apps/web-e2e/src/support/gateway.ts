import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

/**
 * Stands in for Konnect: the two calls of its documentation, and a page to pay on. It sends the
 * customer back through the webhook, as Konnect does.
 */
const PORT = 4300;
const ORIGIN = `http://localhost:${PORT}`;

interface Payment {
  readonly amount: number;
  readonly token: string;
  readonly webhook: string;
  status: 'pending' | 'completed';
}

const payments = new Map<string, Payment>();

const pageOf = (ref: string): string => `<!doctype html><html lang="en"><title>Gateway</title>
<h1>Gateway</h1>
<p><a href="/pay/${ref}/now">Pay</a></p>
<p><a href="/pay/${ref}/later">Pay, and let the store wait</a></p>
<p><a href="/pay/${ref}/arrived">The money arrives</a></p></html>`;

createServer((request, response) => {
  const [, first = '', ref = '', action] = new URL(request.url ?? '/', ORIGIN).pathname.split('/');
  const json = (body: object): void => {
    response.setHeader('Content-Type', 'application/json').end(JSON.stringify(body));
  };
  if (first === 'payments' && ref === 'init-payment') {
    const parts: Buffer[] = [];
    request.on('data', (part: Buffer) => parts.push(part));
    request.on('end', () => {
      const asked = JSON.parse(Buffer.concat(parts).toString()) as Omit<Payment, 'status'>;
      const id = randomUUID();
      payments.set(id, { ...asked, status: 'pending' });
      json({ payUrl: `${ORIGIN}/pay/${id}`, paymentRef: id });
    });
    return;
  }
  const payment = payments.get(ref);
  if (!payment) {
    response.writeHead(first === '' ? 200 : 404).end();
    return;
  }
  if (first === 'payments') {
    json({ payment });
    return;
  }
  if (action === 'now' || action === 'arrived') payment.status = 'completed';
  if (action === undefined) {
    response.setHeader('Content-Type', 'text/html').end(pageOf(ref));
    return;
  }
  response.writeHead(302, { Location: `${payment.webhook}?payment_ref=${ref}` }).end();
}).listen(PORT);

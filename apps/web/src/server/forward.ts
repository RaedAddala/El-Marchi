import type { RequestHandler } from 'express';
import { request as startRequest } from 'node:http';
import { request as startSecureRequest } from 'node:https';
import { pipeline } from 'node:stream';
import { API_ADDRESS } from './settings';

const OF_THE_CONNECTION = [
  'connection',
  'keep-alive',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
];

/** The API is told who is visiting; what the visitor claims about that themselves is dropped. */
export const forwardToApi: RequestHandler = (req, res) => {
  const headers = { ...req.headers, 'x-forwarded-for': req.ip ?? '' };
  for (const name of OF_THE_CONNECTION) Reflect.deleteProperty(headers, name);

  const url = new URL(req.originalUrl, API_ADDRESS);
  const start = url.protocol === 'https:' ? startSecureRequest : startRequest;
  if (url.origin !== new URL(API_ADDRESS).origin) {
    res.sendStatus(400);
    return;
  }
  const upstream = start(url, { method: req.method, headers }, (answer) => {
    res.writeHead(answer.statusCode ?? 502, answer.headers);
    pipeline(answer, res, () => {
      // Either side may hang up; there is nobody left to tell.
    });
  });
  upstream.on('error', () => {
    // Half an answer, or nobody left to answer: `req.destroyed` would not tell, it is true once the body is read.
    if (res.headersSent || res.destroyed) res.destroy();
    else res.sendStatus(502);
  });
  res.on('close', () => upstream.destroy());
  req.pipe(upstream);
};

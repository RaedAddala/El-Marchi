import type { ErrorRequestHandler } from 'express';

const TEXTS = {
  400: [
    ['ar', 'هذا العنوان غير صحيح.'],
    ['fr', 'Cette adresse n’est pas valable.'],
    ['en', 'This address is not valid.'],
  ],
  500: [
    ['ar', 'السوق مغلقة للحظات. أعد المحاولة بعد دقيقة.'],
    ['fr', 'Le marché est fermé un instant. Réessayez dans une minute.'],
    ['en', 'The market is closed for a moment. Try again in a minute.'],
  ],
} as const;

/** What went wrong before there was a page, so it cannot know the visitor's language. */
export const answerFault: ErrorRequestHandler = (error: unknown, req, res, next) => {
  const status = error instanceof URIError ? 400 : 500;
  const reason = error instanceof Error ? error.message : String(error);
  console.error(`${req.method} ${JSON.stringify(req.path)} answered ${status}: ${reason}`);
  if (res.headersSent) {
    next(error);
    return;
  }
  const lines = TEXTS[status].map(
    ([lang, text]) => `<p lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}">${text}</p>`,
  );
  res
    .status(status)
    .set('Cache-Control', 'private, no-store')
    .type('html')
    .send(
      `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${status}</title><main style="font:1.25rem/1.8 sans-serif;margin:20vh auto;max-width:34rem;padding:1rem;text-align:center">${lines.join('')}<p><a href="/">El-Marchi</a></p></main></html>`,
    );
};

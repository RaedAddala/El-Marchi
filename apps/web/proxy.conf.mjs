// The browser talks to one origin. In development this server forwards the
// API's paths to the API; nothing in the app knows the API's address.
import process from 'node:process';

const target = process.env.API_INTERNAL_URL ?? 'http://localhost:3000';

// With the slash at the end: a key is matched as the start of the path, and
// without it a page named `/apiary` or `/media-kit` would go to the API too.
export default {
  '/api/': { target },
  '/media/': { target },
};

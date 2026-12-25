// The browser talks to one origin. In development this server forwards the
// API's paths to the API; nothing in the app knows the API's address.
const target = process.env.API_INTERNAL_URL ?? 'http://localhost:3000';

export default {
  '/api': { target },
  '/media': { target },
};

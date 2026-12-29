import process from 'node:process';

const target = process.env.API_INTERNAL_URL ?? 'http://localhost:3000';

export default {
  '/api/': { target },
  '/media/': { target },
};

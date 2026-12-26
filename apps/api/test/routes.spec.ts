import { Controller, Get, Version, VERSION_NEUTRAL } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import * as z from 'zod';
import { ApiDescriptionError, describeApi } from '../src/platform/http/api-description.js';
import { Operation, Tag } from '../src/platform/http/contract.js';
import { Returns } from '../src/platform/http/response.js';
import { listRoutes } from '../src/platform/http/routes.js';
import { startTestApp } from './support/app.js';

const answerSchema = z.object({ generation: z.int() }).meta({ id: 'RoutesAnswer' });

@Tag('Generations', 'A route that exists in two versions.')
@Controller(['things', 'objects'])
class GenerationsController {
  @Get(':id/parts')
  @Operation('listParts', 'The first shape of the answer')
  @Returns(answerSchema)
  first() {
    return { generation: 1 };
  }

  @Get(':id/parts')
  @Version('2')
  @Operation('listPartsAgain', 'The second shape of the answer')
  @Returns(answerSchema)
  second() {
    return { generation: 2 };
  }
}

/** Served outside the versions, as a file route would be. */
@Controller({ path: 'files', version: VERSION_NEUTRAL })
class NeutralController {
  @Get(':name')
  read() {
    return { neutral: true };
  }
}

describe('the routes of the versioned API', () => {
  it('are listed as clients call them, one per path and version, without the neutral ones', async () => {
    const api = await startTestApp({ controllers: [GenerationsController, NeutralController] });
    try {
      const listed = listRoutes(api.app).map((route) => `${route.method} ${route.path}`);

      expect(listed).toEqual([
        'get /api/v1/config',
        'get /api/v1/health',
        'get /api/v1/objects/{id}/parts',
        'get /api/v1/things/{id}/parts',
        'get /api/v2/objects/{id}/parts',
        'get /api/v2/things/{id}/parts',
      ]);
      // The list is right about where each handler really answers.
      const first = await api.http.get('/api/v1/things/7/parts').expect(200);
      const second = await api.http.get('/api/v2/objects/7/parts').expect(200);
      const neutral = await api.http.get('/api/files/report').expect(200);
      expect([first.body, second.body, neutral.body]).toEqual([
        { generation: 1 },
        { generation: 2 },
        { neutral: true },
      ]);
    } finally {
      await api.close();
    }
  });

  it('cannot be described while the version of the description lags behind the paths', async () => {
    const api = await startTestApp({ controllers: [GenerationsController] });
    try {
      expect(() => describeApi(api.app)).toThrow(ApiDescriptionError);
      expect(() => describeApi(api.app)).toThrow(/newest version in the paths is 2/);
    } finally {
      await api.close();
    }
  });
});

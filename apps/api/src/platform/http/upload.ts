import { MAX_IMAGE_BYTES, PROBLEM_CODES } from '@el-marchi/contracts';
import { createParamDecorator, UseInterceptors, type ExecutionContext } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import { describeRoute } from './contract.js';
import { ProblemException } from './problem.js';

const FIELD = 'file';

const readFile = createParamDecorator((_data: unknown, context: ExecutionContext): Uint8Array => {
  const { file } = context.switchToHttp().getRequest<Request & { file?: { buffer: Buffer } }>();
  if (file) return file.buffer;
  throw new ProblemException(400, PROBLEM_CODES.validationFailed, {
    errors: [{ path: FIELD, in: 'body', code: 'required' }],
  });
});

export function UploadedImage(): ParameterDecorator {
  return (target, method, index) => {
    const descriptor = method && Object.getOwnPropertyDescriptor(target, method);
    if (!descriptor) throw new Error('Only a route can take an upload.');
    const limits = { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 0, parts: 1, headerPairs: 20 };
    UseInterceptors(FileInterceptor(FIELD, { limits }))(target, method, descriptor);
    describeRoute({ upload: true })(target, method, descriptor);
    readFile()(target, method, index);
  };
}

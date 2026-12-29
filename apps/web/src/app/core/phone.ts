import { phoneSchema } from '@el-marchi/contracts';
import * as z from 'zod/mini';

export const barePhone = (phone: string): string => phone.replace(/[\s().-]/g, '');

export const typedPhoneSchema = z.pipe(z.string().check(z.overwrite(barePhone)), phoneSchema);

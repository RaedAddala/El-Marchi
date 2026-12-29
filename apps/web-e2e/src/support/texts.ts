export { default as manage } from '@el-marchi/i18n/messages/manage/en.json' with { type: 'json' };
import ar from '@el-marchi/i18n/messages/web/ar.json' with { type: 'json' };
import en from '@el-marchi/i18n/messages/web/en.json' with { type: 'json' };
import fr from '@el-marchi/i18n/messages/web/fr.json' with { type: 'json' };

export const TEXTS = { ar, fr, en } as const;

export type Locale = keyof typeof TEXTS;

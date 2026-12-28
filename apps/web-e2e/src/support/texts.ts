import manageAr from '@el-marchi/i18n/messages/manage/ar.json' with { type: 'json' };
import manageEn from '@el-marchi/i18n/messages/manage/en.json' with { type: 'json' };
import manageFr from '@el-marchi/i18n/messages/manage/fr.json' with { type: 'json' };
import ar from '@el-marchi/i18n/messages/web/ar.json' with { type: 'json' };
import en from '@el-marchi/i18n/messages/web/en.json' with { type: 'json' };
import fr from '@el-marchi/i18n/messages/web/fr.json' with { type: 'json' };

export const TEXTS = { ar, fr, en } as const;

/** Of the back office. */
export const MANAGE = { ar: manageAr, fr: manageFr, en: manageEn } as const;

export type Locale = keyof typeof TEXTS;

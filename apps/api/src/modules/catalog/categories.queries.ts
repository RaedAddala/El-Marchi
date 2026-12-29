import { eq, and, asc, getColumns, inArray, isNull, or, sql } from 'drizzle-orm';
import { only, type Fields } from '../../platform/db/columns.js';
import type { Changes, Database } from '../../platform/db/database.js';
import { escaped } from '../../platform/db/listing.js';
import { media } from '../../platform/storage/media.schema.js';
import {
  categories,
  categoryTranslations,
  productImages,
  products,
  sellers,
} from './catalog.schema.js';

export type PictureRow = Pick<typeof media.$inferSelect, 'key' | 'widths' | 'hasAvif'>;

type CategoryRow = typeof categories.$inferSelect;

const columns = getColumns(categories);

interface CategoryName {
  readonly locale: string;
  readonly name: string;
}

export interface Languages {
  readonly requested: string;
  readonly fallback: string;
}

const nameIn = ({ requested, fallback }: Languages) => sql<string>`(
  select t.name from ${categoryTranslations} t
  where t.category_id = ${categories.id}
  order by t.locale = ${requested} desc, t.locale = ${fallback} desc, t.locale
  limit 1
)`;

export async function selectCategoryNodes(tx: Database, languages: Languages) {
  // Drizzle omits the table name here, and the subquery would take the inner table's column.
  const id = sql`${categories}.${sql.identifier(categories.id.name)}`;
  return tx
    .select({
      id: categories.id,
      parentId: categories.parentId,
      slug: categories.slug,
      name: nameIn(languages),
      picture: sql<PictureRow | null>`(
        select json_build_object('key', m.key, 'widths', m.widths, 'hasAvif', m.has_avif)
        from ${products} p
        join ${sellers} s on s.id = p.seller_id and s.status = 'active'
        join ${productImages} i on i.product_id = p.id
        join ${media} m on m.id = i.media_id
        where p.status = 'active'
          and p.category_id in (
            select c.id from ${categories} c
            where c.id = ${id} or c.parent_id = ${id}
          )
        order by p.featured desc, p.created_at desc, p.id desc, i.position
        limit 1
      )`,
    })
    .from(categories)
    .orderBy(asc(categories.position), asc(categories.slug));
}

export async function selectCategoriesNamed(
  tx: Database,
  q: string,
  limit: number,
  languages: Languages,
): Promise<{ slug: string; name: string }[]> {
  const part = sql`' ' || search_text(${escaped(q)}) || '%'`;
  return tx
    .select({ slug: categories.slug, name: nameIn(languages) })
    .from(categories)
    .where(
      sql`exists (
        select from ${categoryTranslations} t
        where t.category_id = ${categories}.id and ' ' || search_text(t.name) like ${part}
      )`,
    )
    .orderBy(sql`${categories.parentId} is not null`, asc(categories.position))
    .limit(limit);
}

export async function selectCategoryPath(
  tx: Database,
  id: string,
  languages: Languages,
): Promise<{ slug: string; name: string }[]> {
  return tx
    .select({ slug: categories.slug, name: nameIn(languages) })
    .from(categories)
    .where(
      or(
        eq(categories.id, id),
        sql`${categories.id} = (select c.parent_id from ${categories} c where c.id = ${id})`,
      ),
    )
    .orderBy(sql`${categories.parentId} is not null`);
}

export async function findCategory<Named extends Fields<typeof columns>>(
  tx: Database,
  id: string,
  ...names: Named
) {
  const [found] = await tx
    .select(only(columns, names))
    .from(categories)
    .where(eq(categories.id, id));
  return found;
}

export async function lockTree(tx: Database): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('catalog.categories'))`);
}

export async function selectNames(tx: Database, id: string): Promise<CategoryName[]> {
  return tx
    .select({ locale: categoryTranslations.locale, name: categoryTranslations.name })
    .from(categoryTranslations)
    .where(eq(categoryTranslations.categoryId, id))
    .orderBy(asc(categoryTranslations.locale));
}

export async function insertCategory(
  tx: Database,
  category: Pick<CategoryRow, 'parentId' | 'slug'>,
  names: readonly CategoryName[],
): Promise<string | undefined> {
  const last = sql<number>`(select coalesce(max(c.position), 0) + 1 from ${categories} c)`;
  const [created] = await tx
    .insert(categories)
    .values({ ...category, position: last })
    .onConflictDoNothing({ target: categories.slug })
    .returning({ id: categories.id });
  if (!created) return undefined;
  await insertNames(tx, created.id, names);
  return created.id;
}

async function insertNames(
  tx: Database,
  categoryId: string,
  names: readonly CategoryName[],
): Promise<void> {
  await tx
    .insert(categoryTranslations)
    .values(names.map(({ locale, name }) => ({ categoryId, locale, name })));
}

export async function updateCategoryAt(
  tx: Database,
  id: string,
  version: number,
  change: Changes<Pick<CategoryRow, 'parentId' | 'slug'>>,
): Promise<boolean> {
  const changed = await tx
    .update(categories)
    .set({ ...change, version: version + 1 })
    .where(and(eq(categories.id, id), eq(categories.version, version)))
    .returning({ id: categories.id });
  return changed.length > 0;
}

export async function replaceNames(
  tx: Database,
  id: string,
  names: readonly CategoryName[],
): Promise<void> {
  await tx.delete(categoryTranslations).where(eq(categoryTranslations.categoryId, id));
  await insertNames(tx, id, names);
}

export async function selectChildren(tx: Database, parentId: string | null): Promise<string[]> {
  const rows = await tx
    .select({ id: categories.id })
    .from(categories)
    .where(parentId === null ? isNull(categories.parentId) : eq(categories.parentId, parentId));
  return rows.map(({ id }) => id);
}

export async function orderCategories(tx: Database, ids: readonly string[]): Promise<void> {
  await tx
    .update(categories)
    .set({ position: sql`array_position(${sql.param([...ids])}::uuid[], ${categories.id})` })
    .where(inArray(categories.id, [...ids]));
}

export async function hasSubcategories(tx: Database, id: string): Promise<boolean> {
  const [found] = await tx
    .select({ id: categories.id })
    .from(categories)
    .where(eq(categories.parentId, id))
    .limit(1);
  return found !== undefined;
}

export async function deleteCategoryAt(
  tx: Database,
  id: string,
  version: number,
): Promise<boolean> {
  const deleted = await tx
    .delete(categories)
    .where(and(eq(categories.id, id), eq(categories.version, version)))
    .returning({ id: categories.id });
  return deleted.length > 0;
}

export const categoriesWithin = (tx: Database, slug: string) =>
  tx
    .select({ id: categories.id })
    .from(categories)
    .where(
      or(
        eq(categories.slug, slug),
        inArray(
          categories.parentId,
          tx.select({ id: categories.id }).from(categories).where(eq(categories.slug, slug)),
        ),
      ),
    );

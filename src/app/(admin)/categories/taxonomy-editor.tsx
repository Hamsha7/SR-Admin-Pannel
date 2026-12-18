'use client';
import { useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { Badge, Button, Card, Table, Td, Th, cx } from '@/components/ui';
import { ConfirmAction, ActionButton } from '@/components/client';
import { EntityFormButton, type FieldDef } from '@/components/entity-form';
import type { EditorMedia } from '@/components/media';
import { deleteTaxonomyAction, moveAction, saveTaxonomyAction } from './actions';

export function TaxonomyEditor({ data, banners, canWrite }: { data: any; banners: Record<string, EditorMedia>; canWrite: boolean }) {
  const [catId, setCatId] = useState<string>(data.categories[0]?.id ?? '');
  const cat = data.categories.find((c: any) => c.id === catId);
  const opts = (rows: any[], label = 'label') => rows.map((r) => ({ value: r.id, label: r[label] }));

  const categoryFields: FieldDef[] = [
    { name: 'departmentId', label: 'Department', type: 'select', options: opts(data.departments), required: true },
    { name: 'label', label: 'Name', type: 'text', required: true },
    { name: 'key', label: 'Key', type: 'text', hint: 'lowercase-with-dashes, used in links', required: true },
    { name: 'appCategoryKey', label: 'App category key', type: 'text', hint: 'What the app filters on today: bras, panties, silk-slips, nightwear, loungewear, men-shirts, men-trousers, men-innerwear, kids', required: true },
    { name: 'stylePrefix', label: 'Style code prefix', type: 'text', hint: 'SR-{PREFIX}-001, 2–4 capitals', required: true },
    { name: 'sizeSystemId', label: 'Size system', type: 'select', options: opts(data.sizeSystems) },
    { name: 'defaultReturnRuleId', label: 'Default return rule', type: 'select', options: opts(data.returnRules) },
    { name: 'bannerMediaId', label: 'Category image / banner', type: 'media', folder: 'categories', purpose: 'cms' },
    { name: 'isActive', label: 'Active', type: 'checkbox' },
  ];
  const deleteBtn = (table: string, id: string, what: string) =>
    canWrite && <ConfirmAction label="Delete" confirmText={`Delete ${what}? This can’t be undone.`} action={() => deleteTaxonomyAction(table as any, id)} />;
  const move = (table: any, id: string, scope?: { column: string; value: string }) =>
    canWrite && (
      <span className="inline-flex">
        <ActionButton variant="ghost" label="Move up" action={() => moveAction(table, id, -1, scope)}><ArrowUp size={13} aria-hidden /></ActionButton>
        <ActionButton variant="ghost" label="Move down" action={() => moveAction(table, id, 1, scope)}><ArrowDown size={13} aria-hidden /></ActionButton>
      </span>
    );

  return (
    <div className="flex flex-col gap-6">
      <Card title="Categories" padded={false} actions={canWrite && <EntityFormButton variant="primary" label="Add category" title="Add category" fields={categoryFields} initial={{ isActive: true, departmentId: data.departments[0]?.id }} onSave={(v) => saveTaxonomyAction('categories', null, v)} />}>
        <Table className="rounded-none border-0">
          <thead><tr><Th></Th><Th>Category</Th><Th>Department</Th><Th>App key</Th><Th>Size system</Th><Th>Default return</Th><Th className="text-right">Products</Th><Th></Th></tr></thead>
          <tbody>
            {data.categories.map((c: any) => (
              <tr key={c.id} className={cx('cursor-pointer hover:bg-ivory-warm', c.id === catId && 'bg-gold-soft/40')} onClick={() => setCatId(c.id)}>
                <Td className="w-14">{c.bannerUrl ? <img src={c.bannerUrl} alt="" className="h-10 w-10 rounded object-cover" /> : <div className="h-10 w-10 rounded bg-sand" />}</Td>
                <Td><span className="font-medium">{c.label}</span> <span className="text-xs text-ink-3">SR-{c.stylePrefix}</span> {!c.isActive && <Badge tone="danger">inactive</Badge>}</Td>
                <Td>{c.departmentLabel}</Td>
                <Td className="font-mono text-xs">{c.appCategoryKey}</Td>
                <Td className="text-xs">{c.sizeSystemLabel ?? '—'}</Td>
                <Td className="text-xs">{c.returnRuleLabel ?? '—'}</Td>
                <Td className="text-right tabular">{c.productCount}</Td>
                <Td onClick={(e) => e.stopPropagation()} className="whitespace-nowrap text-right">
                  {move('categories', c.id, { column: 'department_id', value: c.departmentId })}
                  {canWrite && <EntityFormButton variant="ghost" label="Edit" title={`Edit ${c.label}`} fields={categoryFields} initial={c} mediaInfo={banners} onSave={(v) => saveTaxonomyAction('categories', c.id, v)} />}
                  {deleteBtn('categories', c.id, `category “${c.label}”`)}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>

      {cat && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card title={`Garment types · ${cat.label}`} actions={canWrite && <EntityFormButton label="Add type" title="Add garment type" fields={[
            { name: 'label', label: 'Name (admin)', type: 'text', required: true, hint: 'e.g. Balconette Bra' },
            { name: 'appSubcategory', label: 'App subcategory', type: 'text', required: true, hint: 'What the app shows and filters by, e.g. Balconette' },
          ]} initial={{ categoryId: cat.id }} onSave={(v) => saveTaxonomyAction('garment_types', null, { ...v, categoryId: cat.id })} />}>
            <ul className="divide-y divide-line text-sm">
              {data.garmentTypes.filter((g: any) => g.categoryId === cat.id).map((g: any) => (
                <li key={g.id} className="flex items-center justify-between py-2">
                  <span>{g.label} <span className="text-xs text-ink-3">→ “{g.appSubcategory}”</span></span>
                  <span className="whitespace-nowrap">
                    {move('garment_types', g.id, { column: 'category_id', value: cat.id })}
                    {canWrite && <EntityFormButton variant="ghost" label="Edit" title="Edit garment type" fields={[{ name: 'label', label: 'Name', type: 'text' }, { name: 'appSubcategory', label: 'App subcategory', type: 'text' }]} initial={g} onSave={(v) => saveTaxonomyAction('garment_types', g.id, { ...v, categoryId: cat.id })} />}
                    {deleteBtn('garment_types', g.id, `“${g.label}”`)}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
          <Card title={`Fit attributes · ${cat.label}`} actions={canWrite && <EntityFormButton label="Add attribute" title="Add attribute" fields={attrFields} initial={{ inputType: 'select', required: true, options: [] }} onSave={(v) => saveTaxonomyAction('attribute_definitions', null, { ...v, categoryId: cat.id })} />}>
            <ul className="divide-y divide-line text-sm">
              {data.attributes.filter((a: any) => a.categoryId === cat.id).map((a: any) => (
                <li key={a.id} className="flex items-center justify-between gap-2 py-2">
                  <span>
                    <span className="font-medium">{a.label}</span> <Badge>{a.inputType}</Badge> {a.required && <Badge tone="gold">required</Badge>}
                    {a.options.length > 0 && <span className="block text-xs text-ink-3">{a.options.join(' / ')}</span>}
                  </span>
                  <span className="whitespace-nowrap">
                    {move('attribute_definitions', a.id, { column: 'category_id', value: cat.id })}
                    {canWrite && <EntityFormButton variant="ghost" label="Edit" title="Edit attribute" fields={attrFields} initial={a} onSave={(v) => saveTaxonomyAction('attribute_definitions', a.id, { ...v, categoryId: cat.id })} />}
                    {deleteBtn('attribute_definitions', a.id, `attribute “${a.label}” (and its values on products)`)}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Size systems" actions={canWrite && <EntityFormButton label="Add size system" title="Add size system" fields={sizeFields} initial={{ sizes: [] }} onSave={(v) => saveTaxonomyAction('size_systems', null, v)} />}>
          <ul className="divide-y divide-line text-sm">
            {data.sizeSystems.map((s: any) => (
              <li key={s.id} className="flex items-center justify-between gap-2 py-2">
                <span><span className="font-medium">{s.label}</span><span className="block text-xs text-ink-3">{s.sizes.join(' · ')}</span></span>
                <span className="whitespace-nowrap">
                  {canWrite && <EntityFormButton variant="ghost" label="Edit" title="Edit size system" fields={sizeFields} initial={s} onSave={(v) => saveTaxonomyAction('size_systems', s.id, v)} />}
                  {s.usedBy === 0 && deleteBtn('size_systems', s.id, `size system “${s.label}”`)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Return rules" actions={canWrite && <EntityFormButton label="Add rule" title="Add return rule" fields={ruleFields} initial={{ type: 'returnable', windowDays: 7, exchangeAllowed: true }} onSave={(v) => saveTaxonomyAction('return_rules', null, v)} />}>
          <ul className="divide-y divide-line text-sm">
            {data.returnRules.map((r: any) => (
              <li key={r.id} className="flex items-center justify-between gap-2 py-2">
                <span><span className="font-medium">{r.label}</span> <Badge tone={r.type === 'returnable' ? 'success' : 'warn'}>{r.type === 'returnable' ? `${r.windowDays}-day` : r.type.replace('_', ' ')}</Badge><span className="block text-xs text-ink-3">{r.customerText}</span></span>
                <span className="whitespace-nowrap">
                  {canWrite && <EntityFormButton variant="ghost" label="Edit" title="Edit return rule" fields={ruleFields} initial={r} onSave={(v) => saveTaxonomyAction('return_rules', r.id, v)} />}
                  {r.usedBy === 0 && deleteBtn('return_rules', r.id, `rule “${r.label}”`)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Departments" actions={canWrite && <EntityFormButton label="Add department" title="Add department" fields={deptFields} initial={{ isActive: true }} onSave={(v) => saveTaxonomyAction('departments', null, v)} />}>
          <ul className="divide-y divide-line text-sm">
            {data.departments.map((d: any) => (
              <li key={d.id} className="flex items-center justify-between py-2">
                <span>{d.label} <span className="text-xs text-ink-3">{d.key} · {d.categoryCount} categories</span> {!d.isActive && <Badge tone="danger">inactive</Badge>}</span>
                <span className="whitespace-nowrap">{move('departments', d.id)}{canWrite && <EntityFormButton variant="ghost" label="Edit" title="Edit department" fields={deptFields} initial={d} onSave={(v) => saveTaxonomyAction('departments', d.id, v)} />}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Brands" actions={canWrite && <EntityFormButton label="Add brand" title="Add brand" fields={[{ name: 'name', label: 'Brand name', type: 'text', required: true }, { name: 'isActive', label: 'Active', type: 'checkbox' }]} initial={{ isActive: true }} onSave={(v) => saveTaxonomyAction('brands', null, v)} />}>
          <ul className="divide-y divide-line text-sm">
            {data.brands.map((b: any) => (
              <li key={b.id} className="flex items-center justify-between py-1.5">
                <span>{b.name} {!b.isActive && <Badge tone="danger">hidden</Badge>}</span>
                <span className="whitespace-nowrap">{move('brands', b.id)}{canWrite && <EntityFormButton variant="ghost" label="Edit" title="Edit brand" fields={[{ name: 'name', label: 'Brand name', type: 'text' }, { name: 'isActive', label: 'Active', type: 'checkbox' }]} initial={b} onSave={(v) => saveTaxonomyAction('brands', b.id, v)} />}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}

const attrFields: FieldDef[] = [
  { name: 'label', label: 'Label', type: 'text', required: true, hint: 'e.g. Wire Type' },
  { name: 'key', label: 'Key', type: 'text', required: true, hint: 'lowercase_with_underscores, e.g. wire_type' },
  { name: 'inputType', label: 'Input type', type: 'select', required: true, options: [{ value: 'select', label: 'Dropdown' }, { value: 'multiselect', label: 'Multi-select' }, { value: 'text', label: 'Text' }, { value: 'number', label: 'Number' }] },
  { name: 'options', label: 'Options', type: 'list', hint: 'For dropdowns: comma separated' },
  { name: 'required', label: 'Required to publish', type: 'checkbox' },
];
const sizeFields: FieldDef[] = [
  { name: 'label', label: 'Label', type: 'text', required: true },
  { name: 'name', label: 'Key', type: 'text', required: true, hint: 'lowercase_with_underscores' },
  { name: 'sizes', label: 'Sizes (in order)', type: 'list', required: true, hint: 'e.g. 30B, 32B, 32C' },
];
const ruleFields: FieldDef[] = [
  { name: 'label', label: 'Label', type: 'text', required: true },
  { name: 'type', label: 'Type', type: 'select', required: true, options: [{ value: 'returnable', label: 'Returnable' }, { value: 'sealed_only', label: 'Sealed-only (hygiene)' }, { value: 'non_returnable', label: 'Non-returnable' }] },
  { name: 'windowDays', label: 'Return window', type: 'select', options: [{ value: '7', label: '7 days' }, { value: '14', label: '14 days' }], hint: 'Only for returnable rules' },
  { name: 'exchangeAllowed', label: 'Size exchange allowed', type: 'checkbox' },
  { name: 'customerText', label: 'Text shown to customers', type: 'textarea' },
];
const deptFields: FieldDef[] = [
  { name: 'label', label: 'Label', type: 'text', required: true },
  { name: 'key', label: 'Key', type: 'text', required: true },
  { name: 'isActive', label: 'Active', type: 'checkbox' },
];

import { createServerSupabaseClient } from '@/lib/supabase/server';
import { formatCentsToBRL } from '@/lib/pricing';
import {
  addRemovableIngredient,
  archiveProduct,
  createCrust,
  createExtra,
  createFlavor,
  createProduct,
  createSize,
  deleteCrust,
  deleteExtra,
  deleteFlavor,
  deleteSize,
  removeRemovableIngredient,
  toggleProductAvailability,
  toggleProductFlavor,
  updateProduct,
} from './actions';

export const dynamic = 'force-dynamic';

export default async function AdminCardapioPage() {
  const supabase = createServerSupabaseClient();

  const [{ data: categories }, { data: products }, { data: sizes }, { data: flavors }, { data: productFlavors }, { data: removable }, { data: crusts }, { data: extras }] =
    await Promise.all([
      supabase.from('categories').select('*').order('sort_order'),
      supabase.from('products').select('*').eq('is_archived', false).order('sort_order'),
      supabase.from('product_sizes').select('*').order('sort_order'),
      supabase.from('flavors').select('*').order('sort_order'),
      supabase.from('product_flavors').select('*'),
      supabase.from('product_removable_ingredients').select('*'),
      supabase.from('crusts').select('*').order('sort_order'),
      supabase.from('extras').select('*').order('sort_order'),
    ]);

  const sizesByProduct = new Map<string, typeof sizes>();
  for (const s of sizes ?? []) {
    sizesByProduct.set(s.product_id, [...(sizesByProduct.get(s.product_id) ?? []), s]);
  }
  const removableByProduct = new Map<string, typeof removable>();
  for (const r of removable ?? []) {
    removableByProduct.set(r.product_id, [...(removableByProduct.get(r.product_id) ?? []), r]);
  }
  const linkedFlavorIds = new Map<string, Set<string>>();
  for (const pf of productFlavors ?? []) {
    const set = linkedFlavorIds.get(pf.product_id) ?? new Set<string>();
    set.add(pf.flavor_id);
    linkedFlavorIds.set(pf.product_id, set);
  }

  return (
    <div className="space-y-10">
      <h1 className="font-display text-2xl font-bold">Cardápio</h1>

      <section>
        <h2 className="mb-3 font-display font-semibold text-brand-gold">Produtos</h2>
        <div className="space-y-3">
          {(products ?? []).map((product) => (
            <details key={product.id} className="rounded-xl2 border border-brand-goldSoft/10 bg-brand-surface p-4">
              <summary className="flex cursor-pointer items-center justify-between">
                <span className="font-semibold">
                  {product.name}{' '}
                  {product.is_demo && <span className="text-xs text-brand-gold">[Exemplo]</span>}
                </span>
                <span className="flex items-center gap-3 text-xs">
                  <form action={toggleProductAvailability}>
                    <input type="hidden" name="id" value={product.id} />
                    <input type="hidden" name="is_available" value={product.is_available ? 'false' : 'true'} />
                    <button
                      className={`rounded-full px-3 py-1 font-semibold ${
                        product.is_available ? 'bg-emerald-500/15 text-emerald-300' : 'bg-red-500/15 text-red-300'
                      }`}
                    >
                      {product.is_available ? 'Disponível' : 'Pausado'}
                    </button>
                  </form>
                </span>
              </summary>

              <div className="mt-4 grid gap-6 lg:grid-cols-2">
                <form action={updateProduct} encType="multipart/form-data" className="space-y-2">
                  <input type="hidden" name="id" value={product.id} />
                  <Field label="Nome">
                    <input name="name" defaultValue={product.name} className="input" />
                  </Field>
                  <Field label="Descrição">
                    <textarea name="description" defaultValue={product.description ?? ''} className="input" rows={2} />
                  </Field>
                  <Field label="Categoria">
                    <select name="category_id" defaultValue={product.category_id ?? ''} className="input">
                      <option value="">Sem categoria</option>
                      {(categories ?? []).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Foto">
                    {product.image_url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={product.image_url} alt={product.name} className="mb-2 h-20 w-20 rounded-lg object-cover" />
                    )}
                    <input name="image_file" type="file" accept="image/*" className="input" />
                    <details className="mt-1">
                      <summary className="cursor-pointer text-xs text-brand-muted">ou colar um link (opcional)</summary>
                      <input name="image_url" defaultValue={product.image_url ?? ''} placeholder="https://..." className="input mt-1" />
                    </details>
                  </Field>
                  <Field label="Preço base (se não usar tamanhos)">
                    <input
                      name="base_price"
                      type="number"
                      step="0.01"
                      defaultValue={product.base_price_cents ? product.base_price_cents / 100 : ''}
                      className="input"
                    />
                  </Field>
                  <Field label="Preço promocional">
                    <input
                      name="promo_price"
                      type="number"
                      step="0.01"
                      defaultValue={product.promo_price_cents ? product.promo_price_cents / 100 : ''}
                      className="input"
                    />
                  </Field>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="is_pizza" defaultChecked={product.is_pizza} /> É uma pizza (permite
                    sabores/borda)
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="allow_half_and_half" defaultChecked={product.allow_half_and_half} />{' '}
                    Permite meio a meio
                  </label>
                  <Field label="Máx. sabores (padrão, sem tamanho específico)">
                    <input
                      name="max_flavors_default"
                      type="number"
                      min={1}
                      defaultValue={product.max_flavors_default}
                      className="input"
                    />
                  </Field>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="is_featured" defaultChecked={product.is_featured} /> Destaque na
                    página inicial
                  </label>
                  <button className="btn-primary">Salvar alterações</button>
                </form>

                <div className="space-y-4">
                  <div>
                    <h4 className="mb-1 text-sm font-semibold text-brand-gold">Tamanhos</h4>
                    <ul className="mb-2 space-y-1 text-sm">
                      {(sizesByProduct.get(product.id) ?? []).map((size) => (
                        <li key={size.id} className="flex items-center justify-between">
                          <span>
                            {size.name} — {formatCentsToBRL(size.price_cents)} (até {size.max_flavors} sabor
                            {size.max_flavors > 1 ? 'es' : ''})
                          </span>
                          <form action={deleteSize}>
                            <input type="hidden" name="id" value={size.id} />
                            <button className="text-xs text-red-400">remover</button>
                          </form>
                        </li>
                      ))}
                    </ul>
                    <form action={createSize} className="flex flex-wrap gap-2">
                      <input type="hidden" name="product_id" value={product.id} />
                      <input name="name" placeholder="Nome (ex.: Grande)" className="input flex-1" required />
                      <input name="price" type="number" step="0.01" placeholder="Preço" className="input w-24" required />
                      <input name="max_flavors" type="number" min={1} defaultValue={1} className="input w-20" />
                      <button className="btn-secondary">Adicionar</button>
                    </form>
                  </div>

                  {product.is_pizza && (
                    <div>
                      <h4 className="mb-1 text-sm font-semibold text-brand-gold">Sabores liberados</h4>
                      <div className="max-h-40 space-y-1 overflow-y-auto text-sm">
                        {(flavors ?? []).map((flavor) => {
                          const linked = linkedFlavorIds.get(product.id)?.has(flavor.id) ?? false;
                          return (
                            <form key={flavor.id} action={toggleProductFlavor} className="flex items-center gap-2">
                              <input type="hidden" name="product_id" value={product.id} />
                              <input type="hidden" name="flavor_id" value={flavor.id} />
                              <input type="hidden" name="linked" value={linked ? 'false' : 'true'} />
                              <button
                                type="submit"
                                className={`h-4 w-4 rounded border ${linked ? 'border-brand-gold bg-brand-gold' : 'border-brand-goldSoft/30'}`}
                                aria-label={linked ? 'Desvincular' : 'Vincular'}
                              />
                              <span>{flavor.name}</span>
                            </form>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div>
                    <h4 className="mb-1 text-sm font-semibold text-brand-gold">Ingredientes removíveis</h4>
                    <ul className="mb-2 space-y-1 text-sm">
                      {(removableByProduct.get(product.id) ?? []).map((r) => (
                        <li key={r.id} className="flex items-center justify-between">
                          <span>{r.name}</span>
                          <form action={removeRemovableIngredient}>
                            <input type="hidden" name="id" value={r.id} />
                            <button className="text-xs text-red-400">remover</button>
                          </form>
                        </li>
                      ))}
                    </ul>
                    <form action={addRemovableIngredient} className="flex gap-2">
                      <input type="hidden" name="product_id" value={product.id} />
                      <input name="name" placeholder="Ex.: cebola" className="input flex-1" required />
                      <button className="btn-secondary">Adicionar</button>
                    </form>
                  </div>

                  <form action={archiveProduct}>
                    <input type="hidden" name="id" value={product.id} />
                    <button className="text-xs text-red-400">Arquivar produto (some do cardápio)</button>
                  </form>
                </div>
              </div>
            </details>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-3 font-display font-semibold text-brand-gold">Novo produto</h2>
        <form action={createProduct} encType="multipart/form-data" className="grid max-w-xl gap-2 rounded-xl2 border border-brand-goldSoft/10 bg-brand-surface p-4">
          <Field label="Nome">
            <input name="name" required className="input" />
          </Field>
          <Field label="Descrição">
            <textarea name="description" className="input" rows={2} />
          </Field>
          <Field label="Categoria">
            <select name="category_id" className="input">
              <option value="">Sem categoria</option>
              {(categories ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Foto">
            <input name="image_file" type="file" accept="image/*" className="input" />
            <details className="mt-1">
              <summary className="cursor-pointer text-xs text-brand-muted">ou colar um link (opcional)</summary>
              <input name="image_url" placeholder="https://..." className="input mt-1" />
            </details>
          </Field>
          <Field label="Preço base (se não for usar tamanhos)">
            <input name="base_price" type="number" step="0.01" className="input" />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="is_pizza" /> É uma pizza
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="allow_half_and_half" /> Permite meio a meio
          </label>
          <Field label="Máx. sabores padrão">
            <input name="max_flavors_default" type="number" min={1} defaultValue={1} className="input" />
          </Field>
          <button className="btn-primary mt-2">Cadastrar produto</button>
        </form>
      </section>

      <section className="grid gap-6 lg:grid-cols-3">
        <div>
          <h2 className="mb-2 font-display font-semibold text-brand-gold">Sabores</h2>
          <ul className="mb-2 space-y-1 text-sm">
            {(flavors ?? []).map((f) => (
              <li key={f.id} className="flex justify-between">
                <span>
                  {f.name} {f.additional_price_cents > 0 && `(+${formatCentsToBRL(f.additional_price_cents)})`}
                </span>
                <form action={deleteFlavor}>
                  <input type="hidden" name="id" value={f.id} />
                  <button className="text-xs text-red-400">remover</button>
                </form>
              </li>
            ))}
          </ul>
          <form action={createFlavor} className="space-y-2">
            <input name="name" placeholder="Nome do sabor" required className="input" />
            <input name="additional_price" type="number" step="0.01" placeholder="Acréscimo (opcional)" className="input" />
            <button className="btn-secondary">Adicionar sabor</button>
          </form>
        </div>

        <div>
          <h2 className="mb-2 font-display font-semibold text-brand-gold">Bordas</h2>
          <ul className="mb-2 space-y-1 text-sm">
            {(crusts ?? []).map((c) => (
              <li key={c.id} className="flex justify-between">
                <span>
                  {c.name} {c.price_cents > 0 && `(+${formatCentsToBRL(c.price_cents)})`}
                </span>
                <form action={deleteCrust}>
                  <input type="hidden" name="id" value={c.id} />
                  <button className="text-xs text-red-400">remover</button>
                </form>
              </li>
            ))}
          </ul>
          <form action={createCrust} className="space-y-2">
            <input name="name" placeholder="Nome da borda" required className="input" />
            <input name="price" type="number" step="0.01" placeholder="Preço (opcional)" className="input" />
            <button className="btn-secondary">Adicionar borda</button>
          </form>
        </div>

        <div>
          <h2 className="mb-2 font-display font-semibold text-brand-gold">Adicionais</h2>
          <ul className="mb-2 space-y-1 text-sm">
            {(extras ?? []).map((e) => (
              <li key={e.id} className="flex justify-between">
                <span>
                  {e.name} {e.price_cents > 0 && `(+${formatCentsToBRL(e.price_cents)})`}
                </span>
                <form action={deleteExtra}>
                  <input type="hidden" name="id" value={e.id} />
                  <button className="text-xs text-red-400">remover</button>
                </form>
              </li>
            ))}
          </ul>
          <form action={createExtra} className="space-y-2">
            <input name="name" placeholder="Nome do adicional" required className="input" />
            <input name="price" type="number" step="0.01" placeholder="Preço (opcional)" className="input" />
            <button className="btn-secondary">Adicionar adicional</button>
          </form>
        </div>
      </section>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-brand-muted">{label}</span>
      {children}
    </label>
  );
}

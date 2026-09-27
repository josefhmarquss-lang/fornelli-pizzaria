import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createCategory, deleteCategory, updateCategory } from '../actions';

export const dynamic = 'force-dynamic';

export default async function AdminCategoriesPage() {
  const supabase = createServerSupabaseClient();
  const { data: categories } = await supabase.from('categories').select('*').order('sort_order');

  return (
    <div className="space-y-8">
      <h1 className="font-display text-2xl font-bold">Categorias</h1>

      <div className="space-y-3">
        {(categories ?? []).map((cat) => (
          <form
            key={cat.id}
            action={updateCategory}
            className="flex flex-wrap items-center gap-3 rounded-xl2 border border-brand-goldSoft/10 bg-brand-surface p-3"
          >
            <input type="hidden" name="id" value={cat.id} />
            <input name="name" defaultValue={cat.name} className="input flex-1" />
            <input
              name="sort_order"
              type="number"
              defaultValue={cat.sort_order}
              className="input w-20"
              title="Ordem"
            />
            <label className="flex items-center gap-1 text-sm text-brand-muted">
              <input type="checkbox" name="is_visible" defaultChecked={cat.is_visible} /> Visível
            </label>
            <button className="btn-secondary">Salvar</button>
            <button formAction={deleteCategory} className="text-xs text-red-400">
              Excluir
            </button>
          </form>
        ))}
      </div>

      <div>
        <h2 className="mb-2 font-display font-semibold text-brand-gold">Nova categoria</h2>
        <form action={createCategory} className="flex max-w-md gap-2">
          <input name="name" required placeholder="Nome da categoria" className="input" />
          <button className="btn-primary">Criar</button>
        </form>
      </div>
    </div>
  );
}

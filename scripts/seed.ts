/**
 * Insere os dados de EXEMPLO ("[DEMO]") descritos em supabase/seed.sql
 * usando o client JS (útil quando você não tem acesso fácil ao SQL Editor).
 * Roda depois das migrations (supabase/migrations/*.sql).
 *
 * Uso: npm run seed
 *
 * Todos os registros criados aqui têm nomes prefixados com "[DEMO]" e
 * is_demo = true — não são o cardápio real da Fornelli. Edite ou remova-os
 * pelo painel administrativo antes de operar comercialmente.
 */
import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) {
    console.error('Defina NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no .env.local.');
    process.exit(1);
  }

  const supabase = createClient(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });

  console.log('Criando categorias de exemplo...');
  const categories = [
    { name: '[DEMO] Pizzas salgadas', slug: 'pizzas-salgadas', sort_order: 1 },
    { name: '[DEMO] Pizzas doces', slug: 'pizzas-doces', sort_order: 2 },
    { name: '[DEMO] Bebidas', slug: 'bebidas', sort_order: 3 },
  ];
  for (const cat of categories) {
    await supabase.from('categories').upsert(cat, { onConflict: 'slug' });
  }
  const { data: cats } = await supabase.from('categories').select('id, slug').in(
    'slug',
    categories.map((c) => c.slug)
  );
  const catBySlug = new Map((cats ?? []).map((c) => [c.slug, c.id]));

  console.log('Criando sabores, bordas e adicionais de exemplo...');
  const { data: flavor1 } = await supabase
    .from('flavors')
    .insert({ name: '[DEMO] Camarão com Catupiry', additional_price_cents: 0, category: 'salgada' })
    .select('id')
    .single();
  const { data: flavor2 } = await supabase
    .from('flavors')
    .insert({ name: '[DEMO] Mussarela', additional_price_cents: 0, category: 'salgada' })
    .select('id')
    .single();
  await supabase.from('crusts').insert({ name: '[DEMO] Borda recheada com catupiry', price_cents: 800 });
  await supabase.from('extras').insert({ name: '[DEMO] Queijo extra', price_cents: 600 });

  console.log('Criando produto de exemplo (pizza salgada meio a meio)...');
  const { data: product } = await supabase
    .from('products')
    .insert({
      category_id: catBySlug.get('pizzas-salgadas') ?? null,
      name: '[DEMO] Pizza Salgada (exemplo)',
      description: 'Produto de demonstração. Substitua pelo cardápio oficial no painel administrativo.',
      is_pizza: true,
      allow_half_and_half: true,
      max_flavors_default: 2,
      is_available: true,
      is_featured: true,
      is_demo: true,
    })
    .select('id')
    .single();

  if (product) {
    await supabase.from('product_sizes').insert([
      { product_id: product.id, name: '[DEMO] Média', price_cents: 4500, max_flavors: 2, sort_order: 1 },
      { product_id: product.id, name: '[DEMO] Grande', price_cents: 5900, max_flavors: 2, sort_order: 2 },
    ]);
    if (flavor1 && flavor2) {
      await supabase.from('product_flavors').insert([
        { product_id: product.id, flavor_id: flavor1.id },
        { product_id: product.id, flavor_id: flavor2.id },
      ]);
    }
  }

  console.log('Criando bebida de exemplo...');
  await supabase.from('products').insert({
    category_id: catBySlug.get('bebidas') ?? null,
    name: '[DEMO] Refrigerante lata (exemplo)',
    is_pizza: false,
    base_price_cents: 700,
    is_available: true,
    is_demo: true,
  });

  console.log('Criando bairro de exemplo para taxa de entrega...');
  await supabase
    .from('delivery_zones')
    .insert({ neighborhood: '[DEMO] Bairro de exemplo (confirme o valor real)', fee_cents: 500, estimated_minutes: 30 });

  console.log('✅ Seed concluído. Acesse o painel administrativo para revisar/editar os dados de exemplo.');
}

main().catch((err) => {
  console.error('Erro ao rodar o seed:', err);
  process.exit(1);
});

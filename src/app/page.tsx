import Storefront from '@/components/storefront/Storefront';
import { getMenuData } from '@/lib/queries';

// Sempre busca dados atualizados do banco — o cardápio é dinâmico e qualquer
// alteração feita pelo administrador deve refletir imediatamente aqui.
export const revalidate = 0;

export default async function HomePage() {
  const menu = await getMenuData();
  return <Storefront menu={menu} />;
}

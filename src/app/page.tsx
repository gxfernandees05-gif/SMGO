import { redirect } from 'next/navigation';

/** O middleware normalmente já intercepta "/". Isto é a rede de segurança. */
export default function Raiz() {
  redirect('/inicio');
}

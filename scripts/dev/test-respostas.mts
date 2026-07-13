import { valorLegivel } from '../../src/components/projetos/respostas-formulario';

const campo = (over: Record<string, unknown>) => ({
  id: 'f', ordem: 0, chave: 'x', label: 'X', tipo: 'texto', obrigatorio: false,
  placeholder: null, ajuda: null, config: {}, condicional: null, mapeia_projeto: null,
  largura: 'full', opcoes: [], ...over,
}) as never;

let falhas = 0;
const t = (rot: string, got: string, esp: string) => {
  const norm = (x: string) => x.replace(/ /g, " ");
  const ok = norm(got) === norm(esp);
  if (!ok) falhas++;
  console.log(`  ${ok ? 'OK  ' : 'FALHA'} ${rot.padEnd(38)} "${got}"${ok ? '' : ` (esperado "${esp}")`}`);
};
const mapas = { bairros: new Map([['b1', 'Tijuca']]), empresas: new Map([['e1', 'Alfa Ltda']]) };

t('texto', valorLegivel(campo({ tipo: 'texto' }), { x: 'Reforma' }, {}), 'Reforma');
t('moeda com separador', valorLegivel(campo({ tipo: 'moeda' }), { x: 50000 }, {}), 'R$ 50.000,00');
t('percentual', valorLegivel(campo({ tipo: 'percentual' }), { x: 42.5 }, {}), '42,5%');
t('data', valorLegivel(campo({ tipo: 'data' }), { x: '2026-07-11' }, {}), '11/07/2026');
t('booleano true', valorLegivel(campo({ tipo: 'booleano' }), { x: true }, {}), 'Sim');
t('radio resolve opcao', valorLegivel(campo({ tipo: 'radio', opcoes: [{ valor: 'alta', rotulo: 'Alta', permite_texto_livre: false }] }), { x: 'alta' }, {}), 'Alta');
t('select fonte bairros', valorLegivel(campo({ tipo: 'select', config: { fonte: 'bairros' } }), { x: 'b1' }, mapas), 'Tijuca');
t('checkbox multi', valorLegivel(campo({ tipo: 'checkbox', opcoes: [{ valor: 'a', rotulo: 'A', permite_texto_livre: false }, { valor: 'b', rotulo: 'B', permite_texto_livre: false }] }), { x: ['a', 'b'] }, {}), 'A, B');
t('opcao Outro com texto livre', valorLegivel(campo({ tipo: 'radio', chave: 'area', opcoes: [{ valor: 'outro', rotulo: 'Outro', permite_texto_livre: true }] }), { area: 'outro', area__outro: 'Saneamento' }, {}), 'Outro (Saneamento)');
t('coordenadas', valorLegivel(campo({ tipo: 'coordenadas' }), { x: { lat: -22.9, lng: -43.1 } }, {}), '-22.9, -43.1');
t('vazio vira travessao', valorLegivel(campo({ tipo: 'texto' }), {}, {}), '—');
t('cnpj formatado', valorLegivel(campo({ tipo: 'cnpj' }), { x: '19131243000197' }, {}), '19.131.243/0001-97');

console.log(`\n  ${falhas === 0 ? 'TUDO OK' : falhas + ' falha(s)'}\n`);
process.exit(falhas === 0 ? 0 : 1);

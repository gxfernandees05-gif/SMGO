/**
 * Line-art dos marcos de Maricá (Cine Henfil, casario, palmeira e o prédio
 * neoclássico da Casa da Cultura) usado como rodapé decorativo da barra
 * lateral. O traço herda `currentColor` — a barra o define num vermelho mais
 * escuro que o fundo, criando um detalhe tom-sobre-tom.
 */
export function SkylineMarica({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 240 112"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {/* Morros ao fundo */}
      <g opacity="0.35">
        <path d="M0 56 Q22 40 42 51 T82 47 Q104 37 124 50 T166 45 Q192 55 216 44 T240 51" />
      </g>

      {/* Chão */}
      <line x1="0" y1="100" x2="240" y2="100" opacity="0.5" />

      {/* Cine Henfil — fachada com marquise arredondada */}
      <g opacity="0.9">
        <path d="M8 100 V63 H64 V100" />
        <path d="M8 63 Q36 43 64 63" />
        <line x1="12" y1="71" x2="60" y2="71" opacity="0.7" />
        <line x1="12" y1="77" x2="60" y2="77" opacity="0.7" />
        <rect x="30" y="88" width="12" height="12" />
        <text
          x="36"
          y="59"
          textAnchor="middle"
          fontSize="7"
          fontWeight="700"
          letterSpacing="0.8"
          fill="currentColor"
          stroke="none"
        >
          CINE
        </text>
      </g>

      {/* Casario */}
      <g opacity="0.85">
        <path d="M80 100 V80 H102 V100" />
        <path d="M77 80 L91 70 L105 80" />
        <rect x="87" y="86" width="8" height="8" />
        <path d="M110 100 V84 H130 V100" />
        <path d="M107 84 L120 75 L133 84" />
        <rect x="116" y="89" width="8" height="7" />
      </g>

      {/* Palmeira */}
      <g opacity="0.8">
        <path d="M150 100 V78" />
        <path d="M150 78 q-11 -3 -16 2 M150 78 q-6 -8 -13 -8 M150 78 q3 -10 11 -9 M150 78 q10 -2 15 4 M150 78 q7 3 8 10" />
      </g>

      {/* Casa da Cultura — prédio neoclássico com frontão e colunas */}
      <g opacity="0.9">
        <path d="M168 100 V72 H232 V100" />
        <path d="M164 72 L200 54 L236 72" />
        <line x1="176" y1="74" x2="176" y2="98" opacity="0.75" />
        <line x1="188" y1="74" x2="188" y2="98" opacity="0.75" />
        <line x1="200" y1="74" x2="200" y2="98" opacity="0.75" />
        <line x1="212" y1="74" x2="212" y2="98" opacity="0.75" />
        <line x1="224" y1="74" x2="224" y2="98" opacity="0.75" />
        <line x1="166" y1="100" x2="234" y2="100" />
      </g>
    </svg>
  );
}

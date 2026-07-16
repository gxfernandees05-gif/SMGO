import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Gera .next/standalone com um server.js autocontido — é o que a imagem
  // Docker executa, sem carregar node_modules inteiro.
  output: "standalone",
};

export default nextConfig;

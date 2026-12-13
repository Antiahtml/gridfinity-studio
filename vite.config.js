import { defineConfig } from 'vite';

export default defineConfig({
  // rutas relativas para que funcione en GitHub Pages (usuario.github.io/repo/)
  base: './',
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['manifold-3d'] },
  build: { target: 'es2022' },
});

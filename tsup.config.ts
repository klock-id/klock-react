import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.tsx', 'src/session.ts', 'src/ui/index.tsx'],
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  splitting: true,
  target: 'es2022',
  external: ['react', 'react-dom', '@klock-id/js'],
});

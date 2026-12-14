import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.tsx', 'src/session.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  splitting: false,
  target: 'es2022',
  external: ['react', 'react-dom', '@klock-id/js'],
});

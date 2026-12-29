import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '../../', '');
  return {
    plugins: [react()],
    // A normal website with several pages. An unknown address gets a 404, which one of the bugs needs.
    appType: 'mpa',
    // Only these three values of the shared settings reach the browser. None of them is a secret.
    define: {
      'import.meta.env.PROJECT_KEY': JSON.stringify(env.DEMO_PROJECT_KEY ?? ''),
      'import.meta.env.API_URL': JSON.stringify(env.VITE_API_URL ?? ''),
      'import.meta.env.DASHBOARD_URL': JSON.stringify(env.WEB_ORIGIN ?? ''),
    },
    build: {
      // Readable names in the stack of an error, because showing them is the point of this shop.
      minify: false,
      rolldownOptions: {
        input: ['index.html', 'shoe/index.html', 'checkout/index.html'],
        output: {
          codeSplitting: {
            // Each bug keeps its own file, so an error says "coupons.js" and not "main.js".
            includeDependenciesRecursively: false,
            groups: [
              // With the shared limits. In a file of their own, the two files would import each other, and
              // the SDK would start before its limits have a value.
              {
                name: 'bugreplay-sdk',
                test: /packages[\\/](sdk|shared)[\\/]src|node_modules[\\/]@rrweb/,
              },
              { name: (id) => /src[\\/]bugs[\\/](\w+)\.ts$/.exec(id)?.[1] ?? null },
            ],
          },
        },
      },
    },
    // The project allows exactly this address, so fail instead of moving to another port.
    server: { port: 5180, strictPort: true },
  };
});

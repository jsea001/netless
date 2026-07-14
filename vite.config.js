import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import mkcert from 'vite-plugin-mkcert';
export default defineConfig({
    plugins: [
        react(),
        VitePWA({
            registerType: 'autoUpdate',
            injectRegister: 'auto',
            manifest: {
                name: 'Netless',
                short_name: 'Netless',
                description: 'Chat and call nearby people without accounts or servers',
                theme_color: '#f8fbff',
                background_color: '#f8fbff',
                display: 'standalone',
                scope: '/',
                start_url: '/',
                icons: [
                    {
                        src: '/favicon.svg',
                        sizes: 'any',
                        type: 'image/svg+xml',
                        purpose: 'any'
                    }
                ]
            },
            workbox: {
                globPatterns: ['**/*.{js,css,html,ico,png,svg,webp}'],
                navigateFallback: 'index.html',
                cleanupOutdatedCaches: true,
                maximumFileSizeToCacheInBytes: 3000000
            }
        }),
        mkcert()
    ],
    server: {
        host: true,
        https: true,
        proxy: {
            '/relay': {
                target: 'http://127.0.0.1:3001',
                changeOrigin: true,
                secure: false
            },
            '/poll': {
                target: 'http://127.0.0.1:3001',
                changeOrigin: true,
                secure: false
            }
        }
    }
});

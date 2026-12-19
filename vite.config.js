import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { agentApi } from './server/vitePlugin.js';

export default defineConfig({ plugins: [react(), agentApi()] });

/// <reference types="vitest" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { luurikoeEditor } from './tools/editor-plugin'

export default defineConfig({
  // The slide editor (editor.html) is served by the dev server only; the
  // production build contains just index.html.
  plugins: [react(), luurikoeEditor()],
  test: {
    environment: 'node',
  },
})

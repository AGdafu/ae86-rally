import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

export default defineConfig({
  root: 'dist',
  publicDir: false,
  plugins: [react()],
  build: {
    outDir: '../out',
    emptyOutDir: true,
    assetsDir: 'assets',
    rollupOptions: {
      input: {
        review: resolve(import.meta.dirname, 'dist/review.html'),
        game: resolve(import.meta.dirname, 'dist/index.html'),
        commentaryAudition: resolve(import.meta.dirname, 'dist/commentary-audition.html'),
        anomalyCommentaryAudition: resolve(import.meta.dirname, 'dist/anomaly-commentary-audition.html'),
        realAnnouncerAudition: resolve(import.meta.dirname, 'dist/real-announcer-audition.html'),
        monsterAudition: resolve(import.meta.dirname, 'dist/monster-audition.html'),
        monsterConceptAudition: resolve(import.meta.dirname, 'dist/monster-concept-audition.html'),
        monster3dFinal: resolve(import.meta.dirname, 'dist/monster-3d-final.html'),
        scp096Preview: resolve(import.meta.dirname, 'dist/scp096-preview.html'),
      },
    },
  },
})

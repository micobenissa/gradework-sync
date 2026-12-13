import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';
import { copyFileSync, mkdirSync, existsSync, readdirSync, statSync, readFileSync, writeFileSync } from 'fs';

// Custom plugin to copy non-React files to dist
function copyExtensionFiles() {
  return {
    name: 'copy-extension-files',
    writeBundle() {
      const copyRecursive = (src, dest) => {
        if (!existsSync(src)) return;
        
        const stat = statSync(src);
        if (stat.isDirectory()) {
          if (!existsSync(dest)) {
            mkdirSync(dest, { recursive: true });
          }
          readdirSync(src).forEach(file => {
            copyRecursive(resolve(src, file), resolve(dest, file));
          });
        } else {
          const destDir = resolve(dest, '..');
          if (!existsSync(destDir)) {
            mkdirSync(destDir, { recursive: true });
          }
          copyFileSync(src, dest);
        }
      };

      const filesToCopy = [
        { from: 'manifest.json', to: 'manifest.json' },
        { from: 'background', to: 'background' },
        { from: 'content', to: 'content' },
        { from: 'utils', to: 'utils' },
        { from: 'icons', to: 'icons' }
      ];

      filesToCopy.forEach(({ from, to }) => {
        const srcPath = resolve(__dirname, from);
        const destPath = resolve(__dirname, 'dist', to);
        copyRecursive(srcPath, destPath);
      });

      // Fix HTML paths to be relative for Chrome extension
      const htmlFiles = [
        resolve(__dirname, 'dist', 'popup', 'popup.html'),
        resolve(__dirname, 'dist', 'options', 'options.html')
      ];

      htmlFiles.forEach(htmlPath => {
        if (existsSync(htmlPath)) {
          let content = readFileSync(htmlPath, 'utf-8');
          // Replace absolute paths with relative paths
          content = content.replace(/src="\/popup\//g, 'src="./');
          content = content.replace(/href="\/popup\//g, 'href="./');
          content = content.replace(/src="\/options\//g, 'src="./');
          content = content.replace(/href="\/options\//g, 'href="./');
          writeFileSync(htmlPath, content, 'utf-8');
        }
      });
    }
  };
}

export default defineConfig({
  plugins: [react(), copyExtensionFiles()],
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: {
        popup: resolve(__dirname, 'popup/popup.html'),
        options: resolve(__dirname, 'options/options.html')
      },
      output: {
        entryFileNames: '[name]/[name].js',
        chunkFileNames: 'chunks/[name]-[hash].js',
        assetFileNames: (assetInfo) => {
          if (assetInfo.name.endsWith('.css')) {
            return '[name]/[name].css';
          }
          return '[name][extname]';
        }
      }
    },
    // Use relative paths for Chrome extension
    base: './'
  },
  resolve: {
    alias: {
      '@': resolve(__dirname, './src')
    }
  }
});


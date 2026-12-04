/// <reference types="@electron-forge/plugin-vite/forge-vite-env" />
declare module '*.css';
declare module '*.md?raw' {
  const content: string;
  export default content;
}

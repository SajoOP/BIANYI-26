/// <reference types="vite/client" />

declare module '*.shu?raw' {
  const content: string;
  export default content;
}

// Vite raw imports are shared by the renderer and main-process content constants.
declare module '*?raw' {
    const content: string;
    export default content;
}

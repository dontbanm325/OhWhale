/*! 分段式表达插件（WhaleLife / WhaleChat 0.1.27）。
 * 入口：WhaleLife 在隔离进程中动态 import 本文件并调用 apply(ctx)。
 */
export { apply } from "./src/plugin.ts";

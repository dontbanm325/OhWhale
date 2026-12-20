/*! 深度思考插件（WhaleChat / WhaleLife）。
 * 入口：WhaleLife 在隔离进程中动态 import 本文件并调用 apply(ctx)。
 * 本插件只提供功能启停/能力门控，不参与聊天请求，不注册工具，也不修改模型配置。
 */
export { apply } from "./src/plugin.ts";

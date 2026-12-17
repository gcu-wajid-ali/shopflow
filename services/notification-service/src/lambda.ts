import { configure } from "@codegenie/serverless-express";
import type { Handler } from "aws-lambda";
import { createApp, ensureReady } from "./app.js";

let handlerInstance: Handler | undefined;

export const handler: Handler = async (event, context, callback) => {
  if (!handlerInstance) {
    await ensureReady();
    handlerInstance = configure({ app: createApp() });
  }
  return handlerInstance(event, context, callback);
};
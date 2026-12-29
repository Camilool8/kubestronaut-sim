import { docsSchema } from "@astrojs/starlight/schema";
import { defineCollection } from "astro:content";
import { repoDocs } from "./loaders/repo-docs.mjs";

export const collections = {
  docs: defineCollection({ loader: repoDocs(), schema: docsSchema() }),
};

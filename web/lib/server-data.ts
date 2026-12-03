// Build-time reads of the exported JSON (server components, generateStaticParams, metadata).
import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FundIndexEntry, Meta, SearchIndex } from "./types";

const DATA = join(process.cwd(), "public", "data");

export function readData<T>(path: string): T {
  return JSON.parse(readFileSync(join(DATA, path), "utf8")) as T;
}

export const getMeta = () => readData<Meta>("meta.json");
export const getFunds = () => readData<FundIndexEntry[]>("funds.json");
export const getSearch = () => readData<SearchIndex>("search.json");
